/**
 * Devotion Index trend geometry (issue #112) — the **request-side** half of the feature.
 * Pure and deterministic, like the rest of `src/domain` (`buildSparkline`,
 * `buildGrowthSeries`): no DB, no I/O, no wall-clock.
 *
 * The current meter (warmth / conversation) is precomputed nightly into `talent_devotion`
 * and read whole (see `getDevotionIndex`). The **trend** is derived here from the talent's
 * already-aggregated {@link GrowthSeries} — the same carry-forward, daily-bucketed series the
 * growth chart uses — so it needs no extra history read on the request path: the heavy
 * carry-forward already happened inside `getTalentGrowth`'s cache scope, and this is a cheap
 * map over the small `GrowthPoint[]`.
 *
 * Each point's value is the **combined devotion density** `(likes + comments) / views` of the
 * talent's catalogue at that day. NULL-safe (UI_SPEC R6): a day missing views, likes, or
 * comments yields `null` (a gap in the sparkline), never a `0` that would read as "fell to
 * the floor". The series is framed **only against the talent's own history** — never compared
 * across talents (no-shaming, principle 1).
 */
import type { GrowthSeries } from './growth';

/** A coarse trend arrow derived from the first vs. last known density in the window. */
export type DevotionDirection = 'up' | 'down' | 'flat';

/** The devotion-density trend behind the meter's sparkline. */
export interface DevotionTrend {
  /**
   * Combined devotion density per day, ascending by date, capped to the most recent
   * {@link DevotionTrendOptions.maxPoints}. A `null` entry is a gap (a day with a hidden /
   * unknown count) — never plotted as `0`.
   */
  values: (number | null)[];
  /**
   * First-known → last-known direction across the window, or `null` when fewer than two
   * days have a known density (not enough to call a direction). A change within
   * {@link FLAT_BAND} of the start counts as `flat`.
   */
  direction: DevotionDirection | null;
}

export interface DevotionTrendOptions {
  /** Keep only the most recent N daily points (a glanceable sparkline). Default 16. */
  maxPoints?: number;
}

const DEFAULT_MAX_POINTS = 16;
/** Relative change band (±2%) within which the trend is reported as `flat`, not up/down. */
const FLAT_BAND = 0.02;

/** Combined density for one growth point, or `null` when any input is missing / non-positive. */
function densityAt(point: GrowthSeries['points'][number]): number | null {
  const { views, likes, comments } = point;
  if (views === null || views <= 0 || likes === null || comments === null) return null;
  return (likes + comments) / views;
}

/** First → last known direction across `values`; `null` with < 2 known points. */
function directionOf(values: (number | null)[]): DevotionDirection | null {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return null;
  const first = known[0];
  const last = known[known.length - 1];
  const delta = last - first;
  // Relative band when the baseline is positive; fall back to an absolute compare at 0.
  const flat = first > 0 ? Math.abs(delta) / first < FLAT_BAND : delta === 0;
  if (flat) return 'flat';
  return delta > 0 ? 'up' : 'down';
}

/**
 * Build the devotion-density trend from a talent's growth series. Safe on every degenerate
 * input — an empty series, an always-hidden metric, or a single day each yield a sensible
 * (often empty / directionless) trend rather than throwing.
 */
export function buildDevotionTrend(
  series: GrowthSeries,
  options: DevotionTrendOptions = {},
): DevotionTrend {
  const maxPoints = Math.max(1, options.maxPoints ?? DEFAULT_MAX_POINTS);
  const values = series.points.slice(-maxPoints).map(densityAt);
  return { values, direction: directionOf(values) };
}
