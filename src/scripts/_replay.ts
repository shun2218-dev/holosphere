/**
 * "Resonance Replay" engine — the pure backend of the flagship Time Machine
 * (issue #133, epic #131; planning `docs/planning/dashboard_roadmap_phase3.md` §3 v1.11.0).
 * It turns a talent's accumulated `video_stats_history` into a **bounded, scrubbable story**:
 *
 *   1. **Downsampled animation frames** — the per-video cumulative view counts re-sampled
 *      onto a *fixed, evenly-spaced* time grid (`MAX_FRAMES` keyframes over the talent's whole
 *      tracked era), one carry-forward value series per racing video. This is the lightweight
 *      input for the client-side bar-chart-race (built on Canvas per the #132 spike verdict):
 *      thousands of raw history rows collapse to ≤ {@link MAX_FRAMES} × ≤ {@link MAX_RACE_VIDEOS}
 *      numbers, never the raw rows.
 *   2. **Event chapters** — story boundaries discovered *automatically, with no manual tagging*
 *      from **comment-velocity spikes** acting as unsupervised event detectors. When a video's
 *      comment velocity surges far above its own normal conversation pace (and clears an absolute
 *      floor), that moment is flagged as a chapter — "here's where everything changed" — without
 *      ever knowing *what* the event was (a graduation, a 3D debut, a viral collab). The label is
 *      the triggering signal itself (which upload, how many × normal), never a fabricated name.
 *
 * It builds on the same per-video **velocity** primitive as Now Rising / The Comeback
 * ({@link computeVelocity}, #110) and inherits the event-detection lessons of The Comeback
 * (v1.10.0): a **dual relative+absolute threshold** is the false-positive guard — the relative
 * test ("≥ N× the video's own baseline") makes a surge stand out regardless of channel size, and
 * the absolute floor ("≥ M comments/day") kills the noisy micro-jumps of tiny/plateaued videos
 * that a purely-relative test would flag against a near-zero baseline.
 *
 * **NULL-safe (the load-bearing rule).** A hidden comment count is `null`, never `0`: a pair with
 * a hidden endpoint yields a `null` comment velocity (via {@link computeVelocity}) and simply does
 * not participate in either the baseline or a spike — a talent who hides comments just gets fewer
 * (or no) chapters, never a fabricated boundary. A comment *decrease* (deletions) is a real signed
 * negative rate that can never be a spike (it fails the positive absolute floor), so a counter
 * reset never invents an event.
 *
 * Pure and framework-free — no DB, no I/O, no wall-clock (it only reads the timestamps it is
 * given) — so the downsampling math and the spike thresholds are exhaustively unit-tested without
 * a database (see `_replay.test.ts`), exactly like `_velocity.ts` / `_comeback.ts`. The nightly
 * analytics job (`refresh-analytics.ts`) fetches each talent's hosted-video history and UPSERTs the
 * result into the per-talent `talent_replay` rollup table; the windowing/row-capping is the job's
 * DB concern, kept out of this module so the output is deterministic. Only the bounded payload —
 * the racer value series + the curated chapters — leaves this module; raw history rows never do.
 */
import { computeVelocity, type VelocitySample } from './_velocity';

/** Milliseconds in one day — the velocity normalization + cooldown unit (per-day). */
const MS_PER_DAY = 86_400_000;

/**
 * The fixed cap on animation frames. The talent's whole tracked era is re-sampled onto this many
 * **evenly-spaced** keyframes (both bounds inclusive), so the payload is bounded regardless of how
 * dense the underlying history is. 60 keyframes is smooth for the Canvas race (the #132 spike held
 * 60 fps with ~7× headroom) while keeping the payload tiny. A talent with fewer than this many
 * distinct sweep times uses one frame per sweep (never *up*-sampled into fabricated motion).
 */
export const MAX_FRAMES = 60;

/**
 * How many of the talent's videos race. A bar-chart-race only ever shows a handful of bars (#132:
 * realistic ≤ ~15), so only the top-{@link MAX_RACE_VIDEOS} by final tracked view count carry a
 * value series — the rest never enter the payload. This is the talent's *own* uploads racing each
 * other (celebratory, never cross-talent — the no-shaming guardrail).
 */
export const MAX_RACE_VIDEOS = 12;

/**
 * Minimum history samples a video needs before its comment velocity can be judged for a chapter:
 * ≥ 3 readings → ≥ 2 consecutive pairs, so there is at least one *other* pair to form the baseline
 * the spike pair is compared against. Fewer than this and there is no "normal" to surge above.
 */
export const CHAPTER_MIN_SAMPLES = 3;

/**
 * The **relative** half of the spike threshold: a pair's comment velocity must be at least this
 * multiple of the video's own baseline conversation pace to qualify as an event. Makes a surge
 * stand out against the video's normal pace independent of its absolute size. (Issue #133: "> 5×
 * normal".)
 */
export const CHAPTER_SPIKE_MULTIPLIER = 5;

/**
 * The **absolute** half of the spike threshold (comments/day) and the single most important
 * false-positive guard: a spike must also clear this floor. It rejects the noisy micro-jumps of
 * quiet videos (e.g. 0→3 comments = a huge *relative* jump over a ~0 baseline, but trivial in
 * absolute terms) that a purely-relative test would flag. A chapter is by definition a *notable*
 * conversation event. Raised from 10 together with the baseline floor (#381) so it stays equal to
 * `CHAPTER_SPIKE_MULTIPLIER × CHAPTER_BASELINE_FLOOR`; a stream with 13 comments a day is not an
 * event.
 */
export const CHAPTER_MIN_COMMENT_VELOCITY = 25;

/**
 * Floor for the baseline used in the relative test and the surge-ratio denominator (comments/day).
 * A perfectly-quiet video has a baseline of ~0, which would make `current / baseline` explode and
 * make `multiplier × baseline` trivially clearable; flooring it keeps the ratio finite/rankable and
 * means a near-silent video must clear `multiplier × floor` (= the absolute floor by construction)
 * to spike. Sits at/below {@link CHAPTER_MIN_COMMENT_VELOCITY} so it never gates qualification on
 * its own — the absolute floor does that.
 *
 * Was 2 until #381: with a 2/day floor most production ratios were simply "peak ÷ 2" (4,034/day →
 * 2,017×), which says nothing about the video's normal pace. 5/day keeps a quiet video's ratio
 * readable and, with {@link CHAPTER_SPIKE_MULTIPLIER}, means a surge needs at least 25/day.
 */
export const CHAPTER_BASELINE_FLOOR = 5;

/**
 * Days after a video is published during which its comment pace is not judged at all (#381). Every
 * upload gets most of its comments in the first days; that burst is the video being new, not an
 * event, and counting it made a fresh MV the "biggest surge" against a near-zero later pace. A pair
 * that *starts* before `publishedAt + CHAPTER_PUBLISH_BURST_DAYS` is left out of both the baseline
 * and the spike candidates. Only applied when the video's publish time is known.
 */
export const CHAPTER_PUBLISH_BURST_DAYS = 7;

/**
 * Cap on the stored surge ratio (#381). Even after the publish burst is excluded and the baseline
 * is floored, a quiet video that goes viral can reach a ratio in the hundreds, and "N hundred times
 * usual" reads as noise rather than information. Ratios above this are stored as the cap, and
 * chapters that tie at the cap are ranked by their actual comments/day instead.
 */
export const CHAPTER_MAX_SPIKE_RATIO = 100;

/**
 * Cooldown window (days) between accepted chapters, applied **globally across all of the talent's
 * videos**. A single fandom event (a graduation, a 3D debut) drives a surge of comments across many
 * uploads at once and across several consecutive sweeps of the same upload; without a cooldown that
 * one event would shatter into a dozen near-simultaneous chapters. The strongest spike (highest
 * surge ratio) in each window is kept and everything within {@link CHAPTER_COOLDOWN_DAYS} of an
 * already-accepted chapter is suppressed — so one event yields one chapter.
 */
export const CHAPTER_COOLDOWN_DAYS = 14;

/** How many chapters the curated story keeps — bounded payload; the strongest surges win. */
export const MAX_CHAPTERS = 8;

/** One hosted video's identity plus its (any-order) `video_stats_history` readings. */
export interface ReplayVideo {
  videoId: string;
  /** Stream title — denormalized into the rollup for the racer label / chapter caption. */
  title: string;
  /** Recent `video_stats_history` readings (any order); the engine sorts them by time. */
  samples: readonly VelocitySample[];
  /**
   * ISO-8601 publish time (`streams.started_at`). When given, the first
   * {@link CHAPTER_PUBLISH_BURST_DAYS} days are left out of chapter detection (#381).
   */
  publishedAt?: string | null;
}

/**
 * One racing video's downsampled track. `values[f]` is the video's cumulative view count carried
 * forward to frame `f`'s timestamp (the most recent reading at or before it), or `null` for frames
 * **before the video's first tracked sample** — a genuine gap (the bar has not appeared yet), never
 * a fabricated `0`. `values.length === frameCount`.
 */
export interface ReplayRacer {
  videoId: string;
  title: string;
  values: (number | null)[];
}

/**
 * One detected event chapter — a comment-velocity spike acting as an unsupervised story boundary.
 * It carries both a **time range** (`startedAt` = the spike moment / boundary, `endedAt` = the next
 * chapter's start or the series end) and the **triggering signal** (which upload spiked and by how
 * much), so the UI can annotate the line without any manual labelling.
 */
export interface ReplayChapter {
  /** ISO-8601 spike time — when the conversation surged; the chapter boundary / its start. */
  startedAt: string;
  /** ISO-8601 chapter end — the next chapter's `startedAt`, or the series end for the last. */
  endedAt: string;
  /** The upload whose comment velocity spiked (the unsupervised trigger). */
  videoId: string;
  /** That upload's title — the closest thing to a human caption we have without manual tagging. */
  title: string;
  /** Comment velocity (comments/day) at the spike — the headline triggering signal. */
  commentsPerDay: number;
  /** The upload's own baseline comment velocity (median of its pairwise rates) the spike broke out of. */
  baselineCommentsPerDay: number;
  /**
   * `commentsPerDay / max(baseline, floor)`, capped at {@link CHAPTER_MAX_SPIKE_RATIO} — how many
   * times its normal conversation pace.
   */
  spikeRatio: number;
}

/**
 * The per-talent `talent_replay` payload. A `type` (not an `interface`) so it carries an implicit
 * index signature and is assignable to the `talent_replay.payload` `Record<string, unknown>`
 * `$type` — mirrors `_now-rising.NowRisingPayload` / `_comeback.ComebackPayload`.
 *
 * **Optimized + strict:** frame *timestamps* are never stored — the grid is evenly spaced, so a
 * consumer reconstructs frame `f`'s time as `lerp(startedAt, endedAt, f / (frameCount − 1))`. Only
 * the racer value series, the curated chapters, and a few scalars cross the wire; no raw history.
 */
export type ReplayPayload = {
  /** Self-describing metric id for consumers. */
  metric: 'resonance_replay';
  /** The basis, restated for downstream consumers. */
  basis: 'view_count_bar_race_with_comment_velocity_chapters';
  /** The talent this replay belongs to (denormalized for self-describing payloads). */
  talentId: string;
  /** ISO-8601 start of the evenly-spaced frame grid (frame 0's time). */
  startedAt: string;
  /** ISO-8601 end of the evenly-spaced frame grid (the final frame's time). */
  endedAt: string;
  /** Number of evenly-spaced frames, both bounds inclusive (2 ≤ frameCount ≤ {@link MAX_FRAMES}). */
  frameCount: number;
  /** The relative-spike multiple applied to chapter detection (restated for the UI caveat). */
  spikeMultiplier: number;
  /** The absolute comments/day floor applied to chapter detection (restated for the UI caveat). */
  minCommentVelocity: number;
  /** Racing uploads, ordered by final tracked view count desc; each carries its per-frame series. */
  racers: ReplayRacer[];
  /** Detected event chapters, ascending by time (≤ {@link MAX_CHAPTERS}). */
  chapters: ReplayChapter[];
};

export interface ReplayOptions {
  /** Override {@link MAX_FRAMES} (tests / tuning). */
  maxFrames?: number;
  /** Override {@link MAX_RACE_VIDEOS}. */
  maxRaceVideos?: number;
  /** Override {@link CHAPTER_SPIKE_MULTIPLIER}. */
  spikeMultiplier?: number;
  /** Override {@link CHAPTER_MIN_COMMENT_VELOCITY}. */
  minCommentVelocity?: number;
  /** Override {@link CHAPTER_BASELINE_FLOOR}. */
  baselineFloor?: number;
  /** Override {@link CHAPTER_COOLDOWN_DAYS}. */
  cooldownDays?: number;
  /** Override {@link CHAPTER_PUBLISH_BURST_DAYS}. */
  publishBurstDays?: number;
  /** Override {@link CHAPTER_MAX_SPIKE_RATIO}. */
  maxSpikeRatio?: number;
  /** Override {@link MAX_CHAPTERS}. */
  maxChapters?: number;
}

/** Round to 2 dp — the persisted comment rates / surge ratio stay tidy and stable. */
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** One usable view sample reduced to (time-as-ms, count) — already filtered to a non-null view. */
interface ViewPoint {
  ms: number;
  count: number;
}

/** Sort a copy of samples ascending by `capturedAt` (ISO-8601 sorts lexicographically by time). */
function sortedByTime(samples: readonly VelocitySample[]): VelocitySample[] {
  return [...samples].sort((a, b) =>
    a.capturedAt < b.capturedAt ? -1 : a.capturedAt > b.capturedAt ? 1 : 0,
  );
}

/** Median of a non-empty numeric list (sorted copy; average of the two middles when even). */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * The evenly-spaced frame-grid times (ms) for a `[minMs, maxMs]` span of `frameCount` frames.
 * Frame 0 is exactly `minMs` and the last is exactly `maxMs`, so the downsample never drops the
 * latest reading. `frameCount` is assumed ≥ 2 (the caller guarantees a real span).
 */
function frameGrid(minMs: number, maxMs: number, frameCount: number): number[] {
  const span = maxMs - minMs;
  const grid = new Array<number>(frameCount);
  for (let f = 0; f < frameCount; f += 1) grid[f] = minMs + (span * f) / (frameCount - 1);
  return grid;
}

/**
 * Carry-forward ("as-of") downsample of one video's view points onto the frame grid: each frame
 * gets the count of the most recent point at or before that frame's time, or `null` for frames
 * before the video's first point (a genuine gap). `points` must be ascending by `ms`; equal
 * timestamps are pre-sorted by count ascending so a duplicate-sweep frame resolves to the highest
 * (latest) count at that instant. A single forward walk keeps it O(frames + points).
 */
function asOfSeries(points: readonly ViewPoint[], grid: readonly number[]): (number | null)[] {
  const values = new Array<number | null>(grid.length);
  let p = 0;
  let current: number | null = null;
  for (let f = 0; f < grid.length; f += 1) {
    while (p < points.length && points[p].ms <= grid[f]) {
      current = points[p].count;
      p += 1;
    }
    values[f] = current;
  }
  return values;
}

/** A spike candidate with full-precision figures retained for a stable sort before rounding. */
interface ChapterCandidate {
  ms: number;
  videoId: string;
  title: string;
  commentsPerDay: number;
  baselineCommentsPerDay: number;
  spikeRatio: number;
}

/**
 * Detect comment-velocity spike candidates for one video. Returns one candidate per qualifying
 * consecutive pair (relative **and** absolute threshold both cleared). Pure: the recency window is
 * the caller's concern.
 *
 * Baseline = the **median** of the video's non-null pairwise comment velocities — robust to the
 * spike itself (one big pair barely moves the median when there are several quiet pairs), so a
 * surge stands out against the video's normal pace. The relative test and the surge ratio use the
 * baseline **floored** at `baselineFloor` so a near-silent (≈0) baseline can't make every blip a
 * "spike"; the reported `baselineCommentsPerDay` keeps the raw median (truthful), exactly as The
 * Comeback reports its raw baseline while ratio-ing against a floored one.
 */
interface SpikeThresholds {
  spikeMultiplier: number;
  minCommentVelocity: number;
  baselineFloor: number;
  publishBurstMs: number;
  maxSpikeRatio: number;
}

function detectVideoSpikes(video: ReplayVideo, thresholds: SpikeThresholds): ChapterCandidate[] {
  const { spikeMultiplier, minCommentVelocity, baselineFloor, publishBurstMs, maxSpikeRatio } =
    thresholds;
  const sorted = sortedByTime(video.samples);
  if (sorted.length < CHAPTER_MIN_SAMPLES) return [];

  // The publish burst (#381): pairs that start before this time are the video being new, not an
  // event. An unknown / unparseable publish time excludes nothing.
  const publishedMs = video.publishedAt ? Date.parse(video.publishedAt) : Number.NaN;
  const judgedFromMs = Number.isFinite(publishedMs)
    ? publishedMs + publishBurstMs
    : Number.NEGATIVE_INFINITY;

  // Per-pair comment velocity via the shared #110 primitive (NULL-safe; null on a hidden endpoint
  // or a zero/negative-gap pair). Keep the rate alongside the end-of-pair time (when the surge was
  // observed).
  const pairs: { ms: number; rate: number }[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const rate = computeVelocity([sorted[i - 1], sorted[i]]).commentsPerDay;
    if (rate === null) continue; // hidden comments / duplicate-timestamp pair — not usable
    const ms = Date.parse(sorted[i].capturedAt);
    if (!Number.isFinite(ms)) continue; // unparseable timestamp — skip rather than mis-place it
    if (!(Date.parse(sorted[i - 1].capturedAt) >= judgedFromMs)) continue; // publish burst
    pairs.push({ ms, rate });
  }
  if (pairs.length < 2) return []; // need a "before" to compare the surge against

  const baseline = median(pairs.map((p) => p.rate));
  const effectiveBaseline = Math.max(baseline, baselineFloor);

  const candidates: ChapterCandidate[] = [];
  for (const pair of pairs) {
    if (pair.rate < minCommentVelocity) continue; // absolute floor — kills quiet-video noise
    if (pair.rate < spikeMultiplier * effectiveBaseline) continue; // relative spike vs. own pace
    candidates.push({
      ms: pair.ms,
      videoId: video.videoId,
      title: video.title,
      commentsPerDay: pair.rate,
      baselineCommentsPerDay: baseline,
      spikeRatio: Math.min(pair.rate / effectiveBaseline, maxSpikeRatio),
    });
  }
  return candidates;
}

/**
 * Greedily select the final chapters from all candidates: strongest surge first, suppressing any
 * candidate within `cooldownMs` of an already-accepted one (globally, across videos — one fandom
 * event = one chapter), capped at `maxChapters`. Returns them **ascending by time**.
 */
function selectChapters(
  candidates: ChapterCandidate[],
  cooldownMs: number,
  maxChapters: number,
): ChapterCandidate[] {
  // Strongest first (tie-break: more comments/day — ratios tie at the cap —, then earlier, then
  // smaller videoId) so the kept chapter in each cooldown
  // window is the most dramatic surge; determinism via the full tie-break chain.
  const byStrength = [...candidates].sort(
    (a, b) =>
      b.spikeRatio - a.spikeRatio ||
      b.commentsPerDay - a.commentsPerDay ||
      a.ms - b.ms ||
      (a.videoId < b.videoId ? -1 : a.videoId > b.videoId ? 1 : 0),
  );

  const accepted: ChapterCandidate[] = [];
  for (const candidate of byStrength) {
    if (accepted.length >= maxChapters) break;
    const tooClose = accepted.some((a) => Math.abs(a.ms - candidate.ms) < cooldownMs);
    if (tooClose) continue;
    accepted.push(candidate);
  }

  return accepted.sort((a, b) => a.ms - b.ms || (a.videoId < b.videoId ? -1 : 1));
}

/**
 * Build a talent's bounded Resonance Replay payload (downsampled racer frames + comment-velocity
 * chapters) from their hosted videos' history.
 *
 * Returns `null` when there is not enough to animate — no video with ≥ 2 distinct, view-bearing
 * sweep times across the whole catalogue (the reality until the metrics sweep has populated a few
 * readings) — so the nightly job writes no row and the read layer returns its empty view (the
 * encouraging empty state). Deterministic: samples are sorted, candidates ranked on full precision,
 * and figures rounded last, so an unchanged dataset yields an identical payload (idempotent UPSERT).
 */
export function buildReplay(
  talentId: string,
  videos: readonly ReplayVideo[],
  options: ReplayOptions = {},
): ReplayPayload | null {
  const maxFrames = options.maxFrames ?? MAX_FRAMES;
  const maxRaceVideos = options.maxRaceVideos ?? MAX_RACE_VIDEOS;
  const spikeMultiplier = options.spikeMultiplier ?? CHAPTER_SPIKE_MULTIPLIER;
  const minCommentVelocity = options.minCommentVelocity ?? CHAPTER_MIN_COMMENT_VELOCITY;
  const baselineFloor = options.baselineFloor ?? CHAPTER_BASELINE_FLOOR;
  const cooldownMs = (options.cooldownDays ?? CHAPTER_COOLDOWN_DAYS) * MS_PER_DAY;
  const publishBurstMs = (options.publishBurstDays ?? CHAPTER_PUBLISH_BURST_DAYS) * MS_PER_DAY;
  const maxSpikeRatio = options.maxSpikeRatio ?? CHAPTER_MAX_SPIKE_RATIO;
  const maxChapters = options.maxChapters ?? MAX_CHAPTERS;

  // 1. Reduce each video to its ascending, view-bearing points (a hidden/absent view count never
  //    enters the race), and gather the set of all distinct sweep times to span the frame grid.
  const viewPointsByVideo = new Map<string, ViewPoint[]>();
  const allTimes = new Set<number>();
  for (const video of videos) {
    const points: ViewPoint[] = [];
    for (const sample of video.samples) {
      if (sample.viewCount === null) continue;
      const ms = Date.parse(sample.capturedAt);
      if (!Number.isFinite(ms)) continue;
      points.push({ ms, count: sample.viewCount });
      allTimes.add(ms);
    }
    if (points.length === 0) continue;
    // Ascending by time, then by count so equal-timestamp duplicates resolve to the highest count.
    points.sort((a, b) => a.ms - b.ms || a.count - b.count);
    viewPointsByVideo.set(video.videoId, points);
  }

  // Need a real span (≥ 2 distinct view-bearing times) to animate anything.
  const distinctTimes = [...allTimes].sort((a, b) => a - b);
  if (distinctTimes.length < 2 || viewPointsByVideo.size === 0) return null;

  const minMs = distinctTimes[0];
  const maxMs = distinctTimes[distinctTimes.length - 1];

  // 2. Frame grid: evenly spaced, capped — and never *up*-sampled past the available distinct
  //    sweep times (no fabricated motion). frameCount ≥ 2 here (distinctTimes.length ≥ 2).
  const frameCount = Math.min(maxFrames, distinctTimes.length);
  const grid = frameGrid(minMs, maxMs, frameCount);

  // 3. Racer selection: rank videos by their final (latest) tracked view count, keep the top-N,
  //    and downsample each onto the shared grid. The last grid time is exactly maxMs, so each
  //    racer's final value is its true latest count — the downsample drops no peak.
  const ranked = [...viewPointsByVideo.entries()]
    .map(([videoId, points]) => ({ videoId, points, finalCount: points[points.length - 1].count }))
    .sort((a, b) => b.finalCount - a.finalCount || (a.videoId < b.videoId ? -1 : 1))
    .slice(0, maxRaceVideos);

  const titleById = new Map(videos.map((v) => [v.videoId, v.title]));
  const racers: ReplayRacer[] = ranked.map(({ videoId, points }) => ({
    videoId,
    title: titleById.get(videoId) ?? videoId,
    values: asOfSeries(points, grid),
  }));

  // 4. Chapters: comment-velocity spikes across ALL videos (not just racers — an event can land on
  //    any upload), merged globally by cooldown and capped. Detected purely from the data.
  const candidates = videos.flatMap((video) =>
    detectVideoSpikes(video, {
      spikeMultiplier,
      minCommentVelocity,
      baselineFloor,
      publishBurstMs,
      maxSpikeRatio,
    }),
  );
  const selected = selectChapters(candidates, cooldownMs, maxChapters);
  const chapters: ReplayChapter[] = selected.map((chapter, i) => ({
    startedAt: new Date(chapter.ms).toISOString(),
    // Range end = the next chapter's start, or the series end for the last chapter.
    endedAt: new Date(i + 1 < selected.length ? selected[i + 1].ms : maxMs).toISOString(),
    videoId: chapter.videoId,
    title: chapter.title,
    commentsPerDay: round2(chapter.commentsPerDay),
    baselineCommentsPerDay: round2(chapter.baselineCommentsPerDay),
    spikeRatio: round2(chapter.spikeRatio),
  }));

  return {
    metric: 'resonance_replay',
    basis: 'view_count_bar_race_with_comment_velocity_chapters',
    talentId,
    startedAt: new Date(minMs).toISOString(),
    endedAt: new Date(maxMs).toISOString(),
    frameCount,
    spikeMultiplier,
    minCommentVelocity,
    racers,
    chapters,
  };
}
