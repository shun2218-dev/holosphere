/**
 * "The Comeback" sleeper-hit detector (issue #123; planning
 * `docs/planning/dashboard_roadmap_phase3.md` §3 v1.10.0 "The Oracle"). Given the recent
 * `video_stats_history` of an **older** stream, it decides whether that stream is *resurfacing*
 * — a long-dormant upload that is suddenly accelerating again ("why is everyone watching this
 * 2021 karaoke again??"). It is the crown jewel of the v1.10.0 release, so the whole module is
 * tuned around one priority: **catch genuine comebacks while never flagging the noisy
 * micro-jumps of tiny videos** (the false-positive rate is the headline deliverable).
 *
 * It sits on the same per-video **velocity** primitive as `_now-rising.ts` ({@link computeVelocity},
 * #110), but answers a different question:
 *
 *   - **Now Rising** = relative *momentum* across the catalogue, baseline-relative per talent
 *     (no-shaming) — it surfaces *new* risers.
 *   - **The Comeback** = a *notable resurrection* of an *old* video. It is deliberately an
 *     **absolute-significance** event (a roster-wide views/day floor), because a "comeback" that
 *     adds 30 views/day is not a story anyone would feature. The two are complementary, not
 *     duplicative.
 *
 * A stream is flagged a comeback only when **every** signal below holds (see {@link buildComebacks}):
 *
 *   1. **Dormant by age.** The video is older than {@link MIN_AGE_DAYS}. Age is measured as
 *      `latestCapturedAt − publishedAt` so the module reads no wall-clock and stays deterministic.
 *      A fresh upload that is naturally rising is *Now Rising*, never a comeback.
 *   2. **Dual-threshold spike** (the noise filter):
 *      - **Relative** — the current view velocity is ≥ {@link RELATIVE_MULTIPLIER}× the video's
 *        own recent *baseline* pace — the per-day velocity of the **longest-gap prior pair** (the
 *        dormant stretch the resurgence broke out of). Because `video_stats_history` is written
 *        *delta-on-change*, a long-dormant video's recent rows are a long quiet gap followed by
 *        fresh surge rows; taking the longest-gap pair (not a mean/median over all pairs) keeps
 *        the baseline pinned to that quiet pace even after the surge has produced several short-Δt
 *        rows — so a real comeback is not masked by its own momentum.
 *      - **Absolute** — the current view velocity is ≥ {@link MIN_ABSOLUTE_VIEWS_PER_DAY}. This is
 *        the guard that kills tiny-video flapping: a 10→30-views jump is a 3× *relative* spike but
 *        only +20 views/day, far below the floor, so it is rejected. Without this floor a "÷ near-
 *        zero baseline" relative test fires on every dormant blip.
 *   3. **Comment-velocity confirmation.** A real fandom event drives fresh *conversation*, not just
 *      an algorithmic / embed view bump, so the comment velocity must be strictly above
 *      {@link MIN_COMMENT_VELOCITY}. **NULL-safe:** when the uploader hides comments the velocity is
 *      `null` — unconfirmable — and the candidate is **dropped** (a deliberate precision-over-recall
 *      choice: we would rather miss a comeback than feature a false one; see {@link buildComebacks}).
 *
 * Pure and framework-free — no DB, no I/O, no wall-clock (it only reads the timestamps it is
 * given) — so the thresholds, the NULL handling, and above all the false-positive behaviour are
 * exhaustively unit-tested without a database (see `_comeback.test.ts`), exactly like
 * `_velocity.ts` / `_now-rising.ts`. The nightly analytics job (`refresh-analytics.ts`) fetches the
 * recent history + each video's publish time and UPSERTs the result under the `comebacks`
 * `analytics_snapshots` key; the recency windowing (which videos are even considered) is the job's
 * DB concern, kept out of this module. Only the curated top-N — id, talent, the current and baseline
 * rates, the surge ratio, age, and a tiny bounded view-count sparkline (which shows the flat-then-
 * spike shape) — is emitted; raw history rows never leave this module.
 */
import { computeVelocity, type VelocitySample } from './_velocity';

/** Milliseconds in one day — the velocity normalization + age unit (per-day). */
const MS_PER_DAY = 86_400_000;

/**
 * Minimum video age (days) to qualify as "dormant". The defining trait of a *comeback* is that
 * an **old** video is resurfacing; a young upload that is climbing is "Now Rising", not a
 * comeback. Age is `latestCapturedAt − publishedAt`, so no wall-clock is read.
 */
export const MIN_AGE_DAYS = 30;

/**
 * The current view velocity must be at least this multiple of the video's recent **baseline**
 * pace to count as a spike. The *relative* half of the dual threshold — it makes a resurgence
 * stand out against a quiet recent pace, independent of the video's absolute size.
 */
export const RELATIVE_MULTIPLIER = 3;

/**
 * The current view velocity must also clear this absolute floor (views/day). The *absolute* half
 * of the dual threshold and the single most important false-positive guard: it rejects the noisy
 * micro-jumps of tiny videos (e.g. 10→30 views = +20/day ≪ 1000) that would otherwise sail through
 * a purely-relative test. A "comeback" is by definition a *notable* event, so a roster-wide floor
 * (not a per-talent baseline) is the right tool here — Now Rising is the no-shaming, relative board.
 */
export const MIN_ABSOLUTE_VIEWS_PER_DAY = 1000;

/**
 * The comment velocity (comments/day across the two most recent samples) must be **strictly
 * greater** than this to confirm a real fandom event. Default `0` → the video must be accruing
 * *fresh* comments, distinguishing an organic resurgence from a silent algorithmic/embed view
 * bump. A hidden comment count yields a `null` velocity (unconfirmable) and the candidate is
 * dropped — never coerced to `0`.
 */
export const MIN_COMMENT_VELOCITY = 0;

/**
 * Divisor floor for the surge ratio (views/day). A perfectly-dormant video has a baseline of
 * exactly `0`, which would make `current / baseline` infinite; flooring the denominator at this
 * value keeps the ratio finite and rankable while still letting the most dramatic resurrections
 * (dead video → big current rate) rank highest. Sits *below* {@link MIN_ABSOLUTE_VIEWS_PER_DAY}
 * so it only ever affects ranking, never qualification.
 */
export const BASELINE_FLOOR = 50;

/**
 * Minimum history samples a video needs before it can be judged: ≥ 2 velocity pairs (at least one
 * *prior* pair to form the baseline plus the *current* pair). Fewer than this and there is no
 * "before" to compare the spike against, so the video is skipped rather than flagged on thin data.
 */
export const MIN_SAMPLES = 3;

/** How many comebacks the curated board keeps (rarer than risers, so a tighter top-N). */
export const TOP_N = 12;

/**
 * Max recent view-count points kept per flagged video for the zero-JS sparkline. Bounded and
 * curated — a glanceable flat-then-spike shape, never the raw history series.
 */
export const MAX_SPARK_POINTS = 8;

/** One candidate stream: its identity, publish time (for age), and the recent history to judge it on. */
export interface ComebackVideo {
  videoId: string;
  /** The hosting talent — the page resolves the display name/color from the roster. */
  talentId: string;
  /** Stream title, for display (curated into the snapshot). */
  title: string;
  /**
   * ISO-8601 publish/stream time (`streams.started_at`). Used only to compute age
   * (`latestCapturedAt − publishedAt`); an unparseable value drops the candidate.
   */
  publishedAt: string;
  /** Recent `video_stats_history` readings (any order); the detector sorts and windows them. */
  samples: readonly VelocitySample[];
}

/** One flagged comeback — the curated entry persisted in the snapshot. */
export interface ComebackEntry {
  videoId: string;
  talentId: string;
  title: string;
  /** Current view velocity (views/day, newest two samples) — the headline "back at" rate. */
  viewsPerDay: number;
  /** The video's dormant baseline pace (longest-gap prior pair, views/day) it surged above. */
  baselineViewsPerDay: number;
  /** `viewsPerDay / max(baselineViewsPerDay, BASELINE_FLOOR)` — how many times its dormant pace. */
  surgeRatio: number;
  /** Comment velocity (comments/day) at the resurgence — always > {@link MIN_COMMENT_VELOCITY}. */
  commentsPerDay: number;
  /** Age in days at the latest reading (`latestCapturedAt − publishedAt`) — "resurfacing after …". */
  ageDays: number;
  /** Newest sample's `capturedAt` ("trending again as of …"); the velocity's reference time. */
  latestCapturedAt: string | null;
  /**
   * Bounded recent view-count series for the sparkline (ascending by time, ≤
   * {@link MAX_SPARK_POINTS}) — shows the flat-then-spike shape. A reading may be `null` (not yet
   * swept), which the renderer draws as a gap rather than a fabricated zero.
   */
  spark: (number | null)[];
}

/**
 * The `'comebacks'` snapshot payload. A `type` (not an `interface`) so it carries an implicit
 * index signature and is assignable to the `analytics_snapshots.payload` `Record<string, unknown>`
 * `$type` — mirrors `_now-rising.NowRisingPayload`.
 */
export type ComebackPayload = {
  /** Self-describing metric id for consumers. */
  metric: 'comebacks';
  /** The detection basis, restated for downstream consumers. */
  basis: 'dormant_video_view_velocity_surge_with_comment_confirmation';
  /** Minimum age (days) a video needed to qualify as dormant. */
  minAgeDays: number;
  /** The relative-spike multiple applied (current vs. baseline). */
  relativeMultiplier: number;
  /** The absolute views/day floor applied (the tiny-video noise guard). */
  minAbsoluteViewsPerDay: number;
  /** The top-N cap applied. */
  topN: number;
  /** Flagged streams, surge-ratio descending (deterministic; see {@link buildComebacks}). */
  entries: ComebackEntry[];
};

export interface ComebackOptions {
  /** Override {@link MIN_AGE_DAYS} (tests / tuning). */
  minAgeDays?: number;
  /** Override {@link RELATIVE_MULTIPLIER}. */
  relativeMultiplier?: number;
  /** Override {@link MIN_ABSOLUTE_VIEWS_PER_DAY}. */
  minAbsoluteViewsPerDay?: number;
  /** Override {@link MIN_COMMENT_VELOCITY}. */
  minCommentVelocity?: number;
  /** Override {@link BASELINE_FLOOR}. */
  baselineFloor?: number;
  /** Override {@link TOP_N}. */
  topN?: number;
  /** Override {@link MAX_SPARK_POINTS}. */
  maxSparkPoints?: number;
}

/** Round to 2 dp — the persisted rates stay tidy and stable. */
const round2 = (n: number): number => Math.round(n * 100) / 100;
/** Round to 3 dp — the persisted surge ratio stays tidy and stable. */
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Sort a copy of the samples ascending by time (ISO-8601 sorts lexicographically by chronology). */
function sortedAscending(samples: readonly VelocitySample[]): VelocitySample[] {
  return [...samples].sort((a, b) =>
    a.capturedAt < b.capturedAt ? -1 : a.capturedAt > b.capturedAt ? 1 : 0,
  );
}

/**
 * Per-day view velocity between two consecutive samples, or `null` when it cannot be computed
 * honestly: a missing view count on either endpoint, a non-positive/unparseable time gap, or a
 * *decrease* (YouTube view totals are monotonic, so a drop is a counter correction — clamped to
 * `null`, never a misleading negative rate). Mirrors `_velocity.ts`'s view-rate semantics for the
 * baseline pairs (the newest pair goes through {@link computeVelocity} instead).
 */
function viewRateBetween(prev: VelocitySample, latest: VelocitySample): number | null {
  if (prev.viewCount == null || latest.viewCount == null) return null;
  const elapsedDays = (Date.parse(latest.capturedAt) - Date.parse(prev.capturedAt)) / MS_PER_DAY;
  if (!Number.isFinite(elapsedDays) || elapsedDays <= 0) return null;
  const delta = latest.viewCount - prev.viewCount;
  if (delta < 0) return null;
  return delta / elapsedDays;
}

/**
 * The recent baseline pace: the per-day view velocity of the **prior** consecutive sample pair
 * (every pair except the newest — that one is the *current* velocity being judged) with the
 * **longest elapsed time**, i.e. the quietest dormant stretch the resurgence broke out of.
 *
 * Why the longest-gap pair rather than a mean/median over all prior pairs: `video_stats_history`
 * is delta-on-change, so a dormant video that resurfaces shows one long quiet gap (large Δt, few
 * views) followed by a run of fresh surge rows (small Δt, many views). A mean/median is dragged
 * upward by those surge pairs the moment there is more than one of them, masking the comeback;
 * the longest-gap pair stays pinned to the dormant pace because a 12-hour surge pair can never
 * out-span a months-long quiet gap. For an evenly-sampled (steadily-active) video every pair has
 * a similar span and a similar rate, so this simply reflects its normal pace — no false spike.
 *
 * Ties on elapsed time keep the earliest qualifying pair (deterministic). Returns `null` when no
 * prior pair has a computable view rate, so the caller drops the candidate rather than inventing a
 * baseline. `sortedAsc` must be ascending by time with length ≥ 2.
 */
function recentBaseline(sortedAsc: readonly VelocitySample[]): number | null {
  let best: { elapsedDays: number; rate: number } | null = null;
  // Pairs (i-1, i) for i in [1, n-2] — i.e. all consecutive pairs except the final (current) one.
  for (let i = 1; i < sortedAsc.length - 1; i += 1) {
    const prev = sortedAsc[i - 1];
    const cur = sortedAsc[i];
    const rate = viewRateBetween(prev, cur);
    if (rate === null) continue; // hidden/decreasing/zero-gap pair — not a usable baseline
    const elapsedDays = (Date.parse(cur.capturedAt) - Date.parse(prev.capturedAt)) / MS_PER_DAY;
    if (best === null || elapsedDays > best.elapsedDays) best = { elapsedDays, rate };
  }
  return best === null ? null : best.rate;
}

/**
 * The bounded, ascending-by-time recent view-count series for a flagged stream's sparkline. Keeps
 * the last {@link MAX_SPARK_POINTS} view counts; a hidden like/comment never enters here, and a
 * `null` view reading is preserved as a gap (never coerced to 0).
 */
function sparkOf(sortedAsc: readonly VelocitySample[], maxSparkPoints: number): (number | null)[] {
  return sortedAsc.slice(-maxSparkPoints).map((s) => s.viewCount);
}

/** A flagged candidate with full-precision figures retained for a stable sort before rounding. */
interface Candidate extends ComebackEntry {
  rawSurge: number;
  rawViews: number;
}

/**
 * Detect resurfacing "comeback" streams across a (recency-windowed) catalogue and return the
 * curated top-N `comebacks` payload, surge-ratio descending.
 *
 * A video is flagged only when ALL hold — dormant by age, a dual-threshold (relative **and**
 * absolute) view-velocity spike, and a confirming positive comment velocity (a hidden comment
 * count is unconfirmable and drops the candidate). Anything indeterminate (< {@link MIN_SAMPLES}
 * samples, a counter reset on the newest pair, a duplicate-timestamp sweep, an unparseable publish
 * time, no computable baseline) is silently skipped — never flagged on thin or dishonest data.
 *
 * Accepts an empty list (no recent history yet) and a roster where nothing qualifies, both yielding
 * `entries: []` so the dashboard shows its encouraging empty state.
 */
export function buildComebacks(
  videos: readonly ComebackVideo[],
  options: ComebackOptions = {},
): ComebackPayload {
  const minAgeDays = options.minAgeDays ?? MIN_AGE_DAYS;
  const relativeMultiplier = options.relativeMultiplier ?? RELATIVE_MULTIPLIER;
  const minAbsoluteViewsPerDay = options.minAbsoluteViewsPerDay ?? MIN_ABSOLUTE_VIEWS_PER_DAY;
  const minCommentVelocity = options.minCommentVelocity ?? MIN_COMMENT_VELOCITY;
  const baselineFloor = options.baselineFloor ?? BASELINE_FLOOR;
  const topN = options.topN ?? TOP_N;
  const maxSparkPoints = options.maxSparkPoints ?? MAX_SPARK_POINTS;

  const candidates: Candidate[] = [];

  for (const video of videos) {
    if (video.samples.length < MIN_SAMPLES) continue; // need a prior pair + the current pair

    const sorted = sortedAscending(video.samples);

    // Current velocity via the shared primitive (NULL-safe; clamps a view decrease to null).
    const velocity = computeVelocity(sorted);
    const current = velocity.viewsPerDay;
    if (current === null) continue; // counter reset / duplicate sweep on the newest pair

    // 1. Dormant by age — an *old* video resurfacing (not a young natural riser).
    if (velocity.latestCapturedAt === null) continue;
    const ageDays =
      (Date.parse(velocity.latestCapturedAt) - Date.parse(video.publishedAt)) / MS_PER_DAY;
    if (!Number.isFinite(ageDays) || ageDays < minAgeDays) continue;

    // 2. Dual-threshold spike. Baseline = recent dormant pace (median of prior-pair velocities).
    const baseline = recentBaseline(sorted);
    if (baseline === null) continue; // no computable "before" — can't judge a surge
    if (current < minAbsoluteViewsPerDay) continue; // absolute floor — kills tiny-video noise
    if (current < relativeMultiplier * baseline) continue; // relative spike vs. its own quiet pace

    // 3. Comment-velocity confirmation — a real fandom event, not a silent algorithmic bump.
    //    NULL (hidden comments) is unconfirmable → drop (precision over recall).
    const comments = velocity.commentsPerDay;
    if (comments === null || comments <= minCommentVelocity) continue;

    const surgeRatio = current / Math.max(baseline, baselineFloor);
    candidates.push({
      videoId: video.videoId,
      talentId: video.talentId,
      title: video.title,
      viewsPerDay: current, // rounded below, after the sort
      baselineViewsPerDay: baseline, // rounded below
      surgeRatio, // rounded below
      commentsPerDay: comments, // rounded below
      ageDays, // rounded below
      latestCapturedAt: velocity.latestCapturedAt,
      spark: sparkOf(sorted, maxSparkPoints),
      rawSurge: surgeRatio,
      rawViews: current,
    });
  }

  // Rank by surge ratio desc (tie-break: current rate desc, then id asc) on full precision, cap to
  // top-N, then round the displayed figures — so rounding never perturbs the order.
  candidates.sort(
    (a, b) =>
      b.rawSurge - a.rawSurge ||
      b.rawViews - a.rawViews ||
      (a.videoId < b.videoId ? -1 : a.videoId > b.videoId ? 1 : 0),
  );

  const entries: ComebackEntry[] = candidates.slice(0, topN).map((c) => ({
    videoId: c.videoId,
    talentId: c.talentId,
    title: c.title,
    viewsPerDay: round2(c.rawViews),
    baselineViewsPerDay: round2(c.baselineViewsPerDay),
    surgeRatio: round3(c.rawSurge),
    commentsPerDay: round2(c.commentsPerDay),
    ageDays: Math.round(c.ageDays),
    latestCapturedAt: c.latestCapturedAt,
    spark: c.spark,
  }));

  return {
    metric: 'comebacks',
    basis: 'dormant_video_view_velocity_surge_with_comment_confirmation',
    minAgeDays,
    relativeMultiplier,
    minAbsoluteViewsPerDay,
    topN,
    entries,
  };
}
