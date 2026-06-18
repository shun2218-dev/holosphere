/**
 * "Now Rising" ranking (issue #111; planning `docs/planning/dashboard_roadmap_phase3.md`
 * §4 issue #2). Given the recent `video_stats_history` of the active catalogue, it ranks
 * the streams **accelerating fastest relative to each talent's own recent pace** — not by
 * raw size — so a smaller oshi whose stream is taking off can top the board (the
 * no-shaming guardrail, UI_SPEC principle 1).
 *
 * The "rising" signal is a **per-talent baseline z-score** of view velocity:
 *
 *   1. Per video, take the instantaneous per-day view velocity from {@link computeVelocity}
 *      (the shared #110 primitive — the two newest samples, NULL/decrease-safe). Videos
 *      with no computable rate (< 2 samples, a counter reset, a duplicate sweep) are
 *      dropped — never ranked on fabricated momentum.
 *   2. Group the computable videos by talent. A talent's qualifying velocities form its
 *      **own baseline** (mean + population stddev). A talent needs at least
 *      {@link MIN_BASELINE_VIDEOS} qualifying videos before any of its streams can rank —
 *      a one- or two-video baseline is too noisy to call a "norm".
 *   3. z = (viewsPerDay − mean) / stddev. A flat baseline (stddev = 0 — every recent
 *      stream moving identically) yields no ranking (division guard + nothing is rising
 *      relative to an identical norm). Only z > 0 — strictly above the talent's own
 *      baseline — counts as "rising".
 *   4. Rank every qualifying stream across the roster by z descending and keep the top
 *      {@link TOP_N}. Because the score is baseline-relative, the absolute view count never
 *      decides the order: a small channel's breakout outranks a giant's routine day.
 *
 * Pure and framework-free — no DB, no I/O, no wall-clock (it only reads the timestamps it
 * is given via `computeVelocity`) — so the z-score math, the baseline guards, and the
 * no-shaming behaviour are exhaustively unit-tested without a database (see
 * `_now-rising.test.ts`), exactly like `_velocity.ts`/`_associations.ts`. The nightly
 * analytics job (`refresh-analytics.ts`) fetches the recent history and UPSERTs the result
 * under the `now_rising` `analytics_snapshots` key; the recency windowing (which videos
 * are "active") is the job's DB concern, kept out of this module so it stays deterministic.
 *
 * Only the curated top-N — id, talent, rate, z-score, and a tiny bounded view-count
 * sparkline series — is emitted; raw history rows never leave this module.
 */
import { computeVelocity, type VelocitySample } from './_velocity';

/**
 * Minimum qualifying-video count a talent needs before its baseline (mean/stddev) is
 * trusted enough to rank any of its streams. Fewer than this and a single reading would
 * define the "norm", making the z-score meaningless.
 */
export const MIN_BASELINE_VIDEOS = 3;

/** How many ranked streams the board keeps (the curated top-N). */
export const TOP_N = 20;

/**
 * Max recent view-count points kept per ranked stream for the zero-JS sparkline. Bounded
 * and curated — a glanceable shape, never the raw history series.
 */
export const MAX_SPARK_POINTS = 8;

/** One candidate stream: its identity plus the recent history samples to score it on. */
export interface NowRisingVideo {
  videoId: string;
  /** The hosting talent — the baseline the video is scored against. */
  talentId: string;
  /** Stream title, for display (curated into the snapshot). */
  title: string;
  /** Recent `video_stats_history` readings (any order); the velocity uses the newest two. */
  samples: readonly VelocitySample[];
}

/** One ranked "Now Rising" stream — the curated entry persisted in the snapshot. */
export interface NowRisingEntry {
  videoId: string;
  talentId: string;
  title: string;
  /** Views gained per day between the two most recent samples (the headline rate). */
  viewsPerDay: number;
  /** Standardized score vs. the talent's own baseline — always > 0 (strictly rising). */
  zScore: number;
  /** Newest sample's `capturedAt` ("rising as of …"); `null` only when no samples. */
  latestCapturedAt: string | null;
  /**
   * Bounded recent view-count series for the sparkline (ascending by time, ≤
   * {@link MAX_SPARK_POINTS}). A reading may be `null` (not yet swept) so the renderer
   * draws a gap rather than a fabricated zero.
   */
  spark: (number | null)[];
  /** How many of the talent's videos formed the baseline (provenance / confidence). */
  baselineSize: number;
}

/**
 * The `'now_rising'` snapshot payload. A `type` (not an `interface`) so it carries an
 * implicit index signature and is assignable to the `analytics_snapshots.payload`
 * `Record<string, unknown>` `$type` — mirrors `_associations.TagEngagementPayload`.
 */
export type NowRisingPayload = {
  /** Self-describing metric id for consumers. */
  metric: 'now_rising';
  /** The ranking basis, restated for downstream consumers (associations, not size). */
  basis: 'views_per_day_zscore_vs_talent_baseline';
  /** Minimum baseline videos a talent needed to qualify. */
  minBaselineVideos: number;
  /** The top-N cap applied. */
  topN: number;
  /** Ranked streams, z-score descending (deterministic; see {@link buildNowRising}). */
  entries: NowRisingEntry[];
};

export interface NowRisingOptions {
  /** Override {@link MIN_BASELINE_VIDEOS} (tests / tuning). */
  minBaselineVideos?: number;
  /** Override {@link TOP_N}. */
  topN?: number;
  /** Override {@link MAX_SPARK_POINTS}. */
  maxSparkPoints?: number;
}

/** Round to 2 dp — the persisted rate (`viewsPerDay`) stays tidy and stable. */
const round2 = (n: number): number => Math.round(n * 100) / 100;
/** Round to 3 dp — the persisted z-score stays tidy and stable. */
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** One scored video carried through the per-talent baseline pass (raw, unrounded). */
interface Scored {
  video: NowRisingVideo;
  viewsPerDay: number;
  latestCapturedAt: string | null;
}

/** A ranking candidate with the raw z-score retained for a stable, full-precision sort. */
interface Candidate extends NowRisingEntry {
  /** Full-precision z used for ordering before the displayed `zScore` is rounded. */
  rawZ: number;
  /** Full-precision rate used for the secondary sort before `viewsPerDay` is rounded. */
  rawRate: number;
}

/**
 * The bounded, ascending-by-time recent view-count series for a stream's sparkline.
 * Sorts a copy (the input may be unordered, like `computeVelocity`'s) and keeps the last
 * {@link MAX_SPARK_POINTS}; view counts only — a hidden like/comment never enters here.
 */
function sparkOf(samples: readonly VelocitySample[], maxSparkPoints: number): (number | null)[] {
  const sorted = [...samples].sort((a, b) =>
    a.capturedAt < b.capturedAt ? -1 : a.capturedAt > b.capturedAt ? 1 : 0,
  );
  return sorted.slice(-maxSparkPoints).map((s) => s.viewCount);
}

/**
 * Rank the roster's streams by how far each is accelerating above its own talent's
 * recent baseline, returning the curated top-N `now_rising` payload.
 *
 * Accepts an empty list (no active history yet — the common case until the metrics sweep
 * populates `video_stats_history`) and rosters where no talent clears the baseline guard,
 * both yielding `entries: []` so the dashboard shows its encouraging empty state.
 */
export function buildNowRising(
  videos: readonly NowRisingVideo[],
  options: NowRisingOptions = {},
): NowRisingPayload {
  const minBaselineVideos = options.minBaselineVideos ?? MIN_BASELINE_VIDEOS;
  const topN = options.topN ?? TOP_N;
  const maxSparkPoints = options.maxSparkPoints ?? MAX_SPARK_POINTS;

  // 1. Per-video velocity via the shared primitive; keep only computable rates, grouped
  //    by talent (the baseline each is scored against).
  const byTalent = new Map<string, Scored[]>();
  for (const video of videos) {
    const velocity = computeVelocity(video.samples);
    if (velocity.viewsPerDay === null) continue; // < 2 samples / reset / duplicate sweep
    let list = byTalent.get(video.talentId);
    if (!list) {
      list = [];
      byTalent.set(video.talentId, list);
    }
    list.push({
      video,
      viewsPerDay: velocity.viewsPerDay,
      latestCapturedAt: velocity.latestCapturedAt,
    });
  }

  // 2–3. Per talent: build the baseline (mean + population stddev) and z-score each video.
  const candidates: Candidate[] = [];
  for (const scored of byTalent.values()) {
    const baselineSize = scored.length;
    if (baselineSize < minBaselineVideos) continue; // too few readings to define a norm

    const mean = scored.reduce((sum, s) => sum + s.viewsPerDay, 0) / baselineSize;
    const variance = scored.reduce((sum, s) => sum + (s.viewsPerDay - mean) ** 2, 0) / baselineSize;
    const stddev = Math.sqrt(variance);
    if (stddev === 0) continue; // flat baseline — nothing rises above an identical norm

    for (const s of scored) {
      const z = (s.viewsPerDay - mean) / stddev;
      if (z <= 0) continue; // at or below the talent's own baseline — not "rising"
      candidates.push({
        videoId: s.video.videoId,
        talentId: s.video.talentId,
        title: s.video.title,
        viewsPerDay: s.viewsPerDay, // rounded below, after the sort
        zScore: z, // rounded below, after the sort
        latestCapturedAt: s.latestCapturedAt,
        spark: sparkOf(s.video.samples, maxSparkPoints),
        baselineSize,
        rawZ: z,
        rawRate: s.viewsPerDay,
      });
    }
  }

  // 4. Rank by z desc (tie-break: rate desc, then id asc) on full precision, cap to top-N,
  //    then round the displayed figures — so rounding never perturbs the order.
  candidates.sort(
    (a, b) =>
      b.rawZ - a.rawZ ||
      b.rawRate - a.rawRate ||
      (a.videoId < b.videoId ? -1 : a.videoId > b.videoId ? 1 : 0),
  );

  const entries: NowRisingEntry[] = candidates.slice(0, topN).map((c) => ({
    videoId: c.videoId,
    talentId: c.talentId,
    title: c.title,
    viewsPerDay: round2(c.rawRate),
    zScore: round3(c.rawZ),
    latestCapturedAt: c.latestCapturedAt,
    spark: c.spark,
    baselineSize: c.baselineSize,
  }));

  return {
    metric: 'now_rising',
    basis: 'views_per_day_zscore_vs_talent_baseline',
    minBaselineVideos,
    topN,
    entries,
  };
}
