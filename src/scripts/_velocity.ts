/**
 * Per-video engagement **velocity** — the shared primitive behind the Time-Series
 * Dashboard "Wave 1" features (planning: `docs/planning/dashboard_roadmap_phase3.md`
 * §3–§4, issue #110). Given one video's `video_stats_history` readings, it returns the
 * **instantaneous per-day rate of change** of views / likes / comments between the two
 * most recent samples.
 *
 * This is deliberately *different* from `src/domain/growth.ts`, which builds a
 * **per-talent aggregate, windowed** trend (carry-forward, daily buckets, N-day
 * lookback) for the desktop growth charts. This primitive is **per-video and
 * instantaneous** — the cross-video building block a nightly accumulator maps over the
 * whole catalogue to rank "Now Rising" (z-score vs. a talent's own baseline, #111) and
 * to sum the roster-wide "Fandom Pulse" (#113). Keep the two separate: chart geometry
 * vs. ranking input.
 *
 * Pure and framework-free (no DB, no I/O, no wall-clock — it only reads the timestamps
 * it is given), so the null-handling and edge cases are exhaustively unit-tested without
 * a database (see `_velocity.test.ts`). It is a **nightly / script-layer** concern
 * (consumed by `refresh-analytics.ts` and its siblings), never the request path.
 *
 * Reuses the {@link Counts} null-semantics from `_metrics-delta.ts`: a hidden
 * like/comment count is `null` (never `0`, which would be a real value that lies), and a
 * metric that is `null` on *either* endpoint yields a `null` velocity for that metric —
 * a gap, not a fabricated rate.
 */
import type { Counts } from './_metrics-delta';

/** Milliseconds in one day — the velocity normalization unit (per-day). */
const MS_PER_DAY = 86_400_000;

/** One `video_stats_history` reading: the counts plus the sweep time they were taken at. */
export interface VelocitySample extends Counts {
  /** ISO-8601 sweep time (`captured_at`). ISO strings sort lexicographically by time. */
  capturedAt: string;
}

/**
 * A video's instantaneous per-day velocity, computed from its two most recent samples.
 * Every rate is `null` when it cannot be computed honestly (see the field docs); a
 * `null` is "unknown / not enough data", never a coerced `0`.
 */
export interface VideoVelocity {
  /**
   * Views gained per day. `null` when there are < 2 samples, the two newest share a
   * timestamp, a view count is missing on either endpoint, or the count *decreased*
   * (YouTube view totals are monotonic non-decreasing, so a drop is a counter
   * correction/reset — not real negative momentum, and it would poison aggregates).
   */
  viewsPerDay: number | null;
  /**
   * Likes gained per day — **signed**. Unlike views, likes legitimately fall (a viewer
   * un-likes), so a negative value is kept as a real signal of cooling engagement.
   * `null` only when undeterminable (< 2 samples, zero elapsed, or a hidden endpoint).
   */
  likesPerDay: number | null;
  /**
   * Comments gained per day — **signed** (comments can be deleted, so decreases are
   * real). `null` only when undeterminable, as for {@link likesPerDay}.
   */
  commentsPerDay: number | null;
  /**
   * Days elapsed between the two most recent samples (fractional — a 12h gap is `0.5`).
   * `null` when there are < 2 samples or a timestamp is unparseable; `0` when the two
   * newest samples share a timestamp (in which case all rates are `null`).
   */
  elapsedDays: number | null;
  /** The newest sample's `capturedAt` ("velocity as of …"); `null` only when no samples. */
  latestCapturedAt: string | null;
  /** How many samples were supplied (provenance / confidence; ≥ 2 is needed for a rate). */
  sampleCount: number;
}

/** The all-`null` result shared by the empty / single-sample / unparseable paths. */
function indeterminate(
  sampleCount: number,
  latestCapturedAt: string | null,
  elapsedDays: number | null,
): VideoVelocity {
  return {
    viewsPerDay: null,
    likesPerDay: null,
    commentsPerDay: null,
    elapsedDays,
    latestCapturedAt,
    sampleCount,
  };
}

/**
 * Per-day rate of one metric across the two endpoints, or `null` when it cannot be
 * computed. `null` on either side → `null` (NULL-safe: a hidden count is unknown, not
 * zero). When `clampNegative` is set (views), a decrease is treated as a counter
 * correction and returns `null` rather than a misleading negative rate.
 */
function rate(
  prev: number | null,
  latest: number | null,
  elapsedDays: number,
  clampNegative: boolean,
): number | null {
  if (prev == null || latest == null) return null;
  const delta = latest - prev;
  if (clampNegative && delta < 0) return null;
  return delta / elapsedDays;
}

/**
 * Compute a video's instantaneous per-day velocity from its history samples.
 *
 * The input need not be sorted; the two **most recent** samples (by `capturedAt`) are
 * used. Fewer than two samples — the common case for a freshly-ingested or long-plateaued
 * video — yields all-`null` rates so the consumer skips it rather than ranking noise.
 */
export function computeVelocity(samples: readonly VelocitySample[]): VideoVelocity {
  if (samples.length === 0) return indeterminate(0, null, null);

  // ISO-8601 timestamps sort lexicographically by chronology; ascending → newest last.
  const sorted = [...samples].sort((a, b) =>
    a.capturedAt < b.capturedAt ? -1 : a.capturedAt > b.capturedAt ? 1 : 0,
  );
  const latest = sorted[sorted.length - 1];
  if (sorted.length < 2) return indeterminate(sorted.length, latest.capturedAt, null);

  const prev = sorted[sorted.length - 2];
  const elapsedDays = (Date.parse(latest.capturedAt) - Date.parse(prev.capturedAt)) / MS_PER_DAY;

  // Guard: unparseable timestamp (NaN) or a zero gap (duplicate sweep) — no honest rate.
  if (!Number.isFinite(elapsedDays) || elapsedDays <= 0) {
    return indeterminate(
      sorted.length,
      latest.capturedAt,
      Number.isFinite(elapsedDays) ? elapsedDays : null,
    );
  }

  return {
    viewsPerDay: rate(prev.viewCount, latest.viewCount, elapsedDays, true),
    likesPerDay: rate(prev.likeCount, latest.likeCount, elapsedDays, false),
    commentsPerDay: rate(prev.commentCount, latest.commentCount, elapsedDays, false),
    elapsedDays,
    latestCapturedAt: latest.capturedAt,
    sampleCount: sorted.length,
  };
}
