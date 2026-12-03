/**
 * "Fandom Pulse" roster heartbeat (issue #113; planning
 * `docs/planning/dashboard_roadmap_phase3.md` §4 issue #4). Given the recent
 * `video_stats_history` of the active catalogue, it produces a **single ambient
 * time-series** of the whole roster's collective view velocity — one summed point per
 * metrics sweep — for the homepage/dashboard "heartbeat" line.
 *
 * The signal is an **aggregate of velocities, bounded by a time window — never the raw
 * history** (the truthful-data guardrail, and the explicit #113 rule):
 *
 *   1. Per video, walk its readings oldest→newest and take the per-day velocity of **each
 *      consecutive pair** via the shared #110 primitive ({@link computeVelocity} — NULL- and
 *      decrease-safe, so a hidden/reset reading yields no fabricated rate). A pair with no
 *      computable view rate is dropped, never counted.
 *   2. Each pair's gain is attributed to the **sweep it was observed at** (the newer
 *      reading's `capturedAt`). Because a sweep stamps the roster over a few minutes (and a
 *      restore can drift far more), readings are first **clustered** into sweeps by time
 *      proximity ({@link SWEEP_GAP_HOURS}) rather than trusting exact-timestamp equality.
 *   3. Within each sweep, **sum** the per-day velocities across every contributing video →
 *      one `viewsPerDay` heartbeat value (plus NULL-safe likes/comments sums). Summing
 *      per-day *velocities* (not raw deltas) keeps the line honest when a sweep is skipped
 *      or a video changes less often — the normalization absorbs the irregular cadence.
 *   4. Sort the sweeps ascending and keep only the most recent {@link MAX_PULSE_POINTS} —
 *      a short, bounded series, never the unbounded history.
 *
 * Pure and framework-free — no DB, no I/O, no wall-clock (it only reads the timestamps it
 * is given) — so the bucket/sum, the sweep clustering, the window bounding, and the
 * NULL-safe behaviour are exhaustively unit-tested without a database (see
 * `_fandom-pulse.test.ts`), exactly like `_velocity.ts`/`_now-rising.ts`. The nightly
 * analytics job (`refresh-analytics.ts`) fetches the bounded recent history and UPSERTs the
 * result under the `fandom_pulse` `analytics_snapshots` key; the recency windowing (which
 * videos are "active") is the job's DB concern, kept out of this module so it stays
 * deterministic.
 */
import { computeVelocity, type VelocitySample } from './_velocity';

/** Milliseconds in one hour — for the sweep-gap clustering threshold. */
const MS_PER_HOUR = 3_600_000;

/**
 * Sweeps land within minutes of each other but a restore/backfill can stamp readings over
 * a much wider spread, while two real sweeps sit ~12h apart. Readings whose `captured_at`
 * are within this many hours of an adjacent reading are treated as the **same sweep**;
 * a larger gap starts a new one. Comfortably separates the twice-daily sweeps (12h apart)
 * while absorbing intra-sweep batch drift and restore spread.
 */
export const SWEEP_GAP_HOURS = 6;

/**
 * How many of the most-recent sweeps the heartbeat keeps — the bounded window. At the
 * twice-daily metrics cadence, 15 points reach back exactly a week, so the activity view
 * can compare the latest sweep with the same sweep a week earlier (#419). Never the
 * unbounded history.
 */
export const MAX_PULSE_POINTS = 15;

/** One candidate video: its recent history readings (any order); consecutive pairs form the deltas. */
export interface FandomPulseVideo {
  /** Recent `video_stats_history` readings; ordering is normalized internally. */
  samples: readonly VelocitySample[];
}

/** One sweep's heartbeat — the roster's summed per-day velocity at that sweep. */
export interface FandomPulsePoint {
  /** ISO-8601 sweep time (the cluster's latest `captured_at`) the gains were observed at. */
  capturedAt: string;
  /** Σ views/day across every contributing video at this sweep (the headline heartbeat). */
  viewsPerDay: number;
  /**
   * Σ likes/day across videos that exposed a like delta; `null` when **none** did (hidden
   * everywhere this sweep) — a gap, never a fabricated `0`.
   */
  likesPerDay: number | null;
  /** Σ comments/day across videos that exposed a comment delta; `null` when none did. */
  commentsPerDay: number | null;
  /** How many videos contributed a (view) velocity to this sweep (provenance / confidence). */
  contributors: number;
}

/**
 * The `'fandom_pulse'` snapshot payload. A `type` (not an `interface`) so it carries an
 * implicit index signature and is assignable to the `analytics_snapshots.payload`
 * `Record<string, unknown>` `$type` — mirrors `_now-rising.NowRisingPayload`.
 */
export type FandomPulsePayload = {
  /** Self-describing metric id for consumers. */
  metric: 'fandom_pulse';
  /** The basis, restated for downstream consumers (a summed velocity, not raw counts). */
  basis: 'sum_views_per_day_across_roster_by_sweep';
  /** Hours-gap that clusters readings into a sweep (provenance). */
  sweepGapHours: number;
  /** The most-recent-N window applied (provenance). */
  windowSize: number;
  /** Heartbeat points, ascending by time, bounded to the last {@link windowSize} sweeps. */
  points: FandomPulsePoint[];
};

export interface FandomPulseOptions {
  /** Override {@link MAX_PULSE_POINTS} (tests / tuning). */
  windowSize?: number;
  /** Override {@link SWEEP_GAP_HOURS} (tests / tuning). */
  sweepGapHours?: number;
}

/** Round views (large) to a whole number — the persisted heartbeat stays tidy and small. */
const roundViews = (n: number): number => Math.round(n);
/** Round likes/comments (small) to 2 dp — persisted values stay tidy and deterministic. */
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** One computed consecutive-pair velocity, tagged with the sweep it was observed at. */
interface PairVelocity {
  /** The newer reading's `capturedAt` — the sweep this gain is attributed to. */
  sweepAt: string;
  viewsPerDay: number;
  likesPerDay: number | null;
  commentsPerDay: number | null;
}

/** A mutable per-sweep accumulator before finalization. */
interface Bucket {
  sweepAt: string;
  views: number;
  likes: number;
  comments: number;
  contributors: number;
  /** Videos that exposed a like / comment delta — so an all-hidden sweep stays `null`. */
  likeContributors: number;
  commentContributors: number;
}

/**
 * Cluster ISO sweep timestamps into sweeps by time proximity: a gap larger than `gapMs`
 * between adjacent (sorted) readings starts a new sweep. Returns a map from each input
 * timestamp to its sweep's representative time (the cluster's **latest** reading), so all
 * of one sweep's drifting batch timestamps collapse to a single bucket key.
 */
function clusterSweeps(times: readonly string[], gapMs: number): Map<string, string> {
  const map = new Map<string, string>();
  // Distinct + ascending: ISO-8601 strings sort lexicographically by chronology.
  const distinct = [...new Set(times)].sort();
  if (distinct.length === 0) return map;

  let cluster: string[] = [distinct[0]];
  const flush = (): void => {
    const rep = cluster[cluster.length - 1]; // ascending → last is the latest = representative
    for (const t of cluster) map.set(t, rep);
  };
  for (let i = 1; i < distinct.length; i += 1) {
    const gap = Date.parse(distinct[i]) - Date.parse(distinct[i - 1]);
    if (gap > gapMs) {
      flush();
      cluster = [];
    }
    cluster.push(distinct[i]);
  }
  flush();
  return map;
}

/**
 * Build the roster's "Fandom Pulse" — a bounded series of the whole catalogue's summed
 * per-day view velocity, one point per metrics sweep.
 *
 * Accepts an empty list and videos with too few samples to form any pair (the common case
 * until the metrics sweep populates `video_stats_history`), both yielding `points: []` so
 * the homepage shows its encouraging empty state.
 */
export function buildFandomPulse(
  videos: readonly FandomPulseVideo[],
  options: FandomPulseOptions = {},
): FandomPulsePayload {
  const windowSize = options.windowSize ?? MAX_PULSE_POINTS;
  const sweepGapHours = options.sweepGapHours ?? SWEEP_GAP_HOURS;
  const gapMs = sweepGapHours * MS_PER_HOUR;

  // 1–2. Per video, the per-day velocity of every consecutive pair (reusing the shared
  //      primitive — NULL/decrease-safe), tagged with the sweep it was observed at.
  const pairs: PairVelocity[] = [];
  for (const { samples } of videos) {
    if (samples.length < 2) continue;
    // ISO-8601 timestamps sort lexicographically by chronology; ascending → newest last.
    const sorted = [...samples].sort((a, b) =>
      a.capturedAt < b.capturedAt ? -1 : a.capturedAt > b.capturedAt ? 1 : 0,
    );
    for (let i = 1; i < sorted.length; i += 1) {
      const velocity = computeVelocity([sorted[i - 1], sorted[i]]);
      // Gate on the view rate: a missing/decreasing/zero-gap pair is not an honest point.
      if (velocity.viewsPerDay === null || velocity.latestCapturedAt === null) continue;
      pairs.push({
        sweepAt: velocity.latestCapturedAt,
        viewsPerDay: velocity.viewsPerDay,
        likesPerDay: velocity.likesPerDay,
        commentsPerDay: velocity.commentsPerDay,
      });
    }
  }

  // Cluster the observed sweep times so batch drift / restore spread collapse per sweep.
  const sweepOf = clusterSweeps(
    pairs.map((p) => p.sweepAt),
    gapMs,
  );

  // 3. Sum per-day velocities within each sweep (NULL-safe: a hidden like/comment is
  //    excluded from its sum, never coerced to 0).
  const buckets = new Map<string, Bucket>();
  for (const pair of pairs) {
    const sweepAt = sweepOf.get(pair.sweepAt) ?? pair.sweepAt;
    let bucket = buckets.get(sweepAt);
    if (!bucket) {
      bucket = {
        sweepAt,
        views: 0,
        likes: 0,
        comments: 0,
        contributors: 0,
        likeContributors: 0,
        commentContributors: 0,
      };
      buckets.set(sweepAt, bucket);
    }
    bucket.views += pair.viewsPerDay;
    bucket.contributors += 1;
    if (pair.likesPerDay !== null) {
      bucket.likes += pair.likesPerDay;
      bucket.likeContributors += 1;
    }
    if (pair.commentsPerDay !== null) {
      bucket.comments += pair.commentsPerDay;
      bucket.commentContributors += 1;
    }
  }

  // 4. Sort sweeps ascending, keep the most recent windowSize (the bounded heartbeat).
  const points: FandomPulsePoint[] = [...buckets.values()]
    .sort((a, b) => (a.sweepAt < b.sweepAt ? -1 : a.sweepAt > b.sweepAt ? 1 : 0))
    .slice(-windowSize)
    .map((b) => ({
      capturedAt: b.sweepAt,
      viewsPerDay: roundViews(b.views),
      likesPerDay: b.likeContributors > 0 ? round2(b.likes) : null,
      commentsPerDay: b.commentContributors > 0 ? round2(b.comments) : null,
      contributors: b.contributors,
    }));

  return {
    metric: 'fandom_pulse',
    basis: 'sum_views_per_day_across_roster_by_sweep',
    sweepGapHours,
    windowSize,
    points,
  };
}
