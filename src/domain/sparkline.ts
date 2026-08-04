/**
 * Sparkline geometry (UI_SPEC §3.3) — the pure, deterministic builder behind the
 * **glanceable mobile growth sparkline**. Like every other `src/domain/` builder
 * (`buildGrowthSeries`, `buildWordCloudLayout`, `computeOrbitalLayout`) it is
 * framework-free: no DOM, no I/O, no wall-clock. It turns the already-aggregated
 * {@link GrowthPoint}s from `buildGrowthSeries` into SVG path strings the
 * server-rendered sparkline emits verbatim — keeping the component a thin renderer
 * and the geometry exhaustively unit-testable.
 *
 * Design choices that matter:
 *   - **Null-safe gaps (R6).** A point whose value is `null` (a hidden / never-known
 *     count) is *not* plotted as `0` — it breaks the line. The x-axis still advances
 *     by index across the gap, so an absence reads as an absence, never a cliff.
 *   - **Index-based x.** A sparkline carries no axis, so points are spaced evenly by
 *     position rather than by calendar date — the shape ("still climbing?") is what
 *     matters, not exact spacing, and it avoids importing date arithmetic.
 *   - **Own-history only.** It receives one talent's aggregate series; nothing here
 *     compares across talents (no-shaming guardrail, UI_SPEC principle 1).
 */

import type { GrowthPoint } from './talent/growth';

export interface SparklineOptions {
  /** viewBox width. Default 240. */
  width?: number;
  /** viewBox height. Default 64. */
  height?: number;
  /** Inset (px) so the stroke and the emphasis dot are never clipped. Default 6. */
  padding?: number;
}

export interface SparklineGeometry {
  width: number;
  height: number;
  /** SVG `d` for each contiguous run of ≥ 2 known points — the drawn line(s). */
  lines: string[];
  /** Matching area-fill `d` (closed to the baseline), parallel to {@link lines}. */
  areas: string[];
  /** Isolated single known points (a run of length 1), rendered as dots so they show. */
  dots: { x: number; y: number }[];
  /** The latest known point, for an emphasis dot; `null` when nothing is plottable. */
  endPoint: { x: number; y: number } | null;
  /** True when at least one line (≥ 2 points) was drawn. */
  hasLine: boolean;
  /** True when every value was `null` (an always-hidden metric) — caller shows a note. */
  allNull: boolean;
}

const DEFAULT_WIDTH = 240;
const DEFAULT_HEIGHT = 64;
const DEFAULT_PADDING = 6;

/** Round to 2 dp so path strings stay small and byte-for-byte deterministic. */
function r(n: number): number {
  return Math.round(n * 100) / 100;
}

const emptyGeometry = (width: number, height: number, allNull: boolean): SparklineGeometry => ({
  width,
  height,
  lines: [],
  areas: [],
  dots: [],
  endPoint: null,
  hasLine: false,
  allNull,
});

/**
 * Build sparkline geometry from a talent's aggregate growth points, plotting the
 * `views` series. Safe on every degenerate input — empty, single-point, all-null,
 * and flat series each yield a sensible (often empty) geometry rather than throwing.
 */
export function buildSparkline(
  points: readonly GrowthPoint[],
  options: SparklineOptions = {},
): SparklineGeometry {
  const width = options.width ?? DEFAULT_WIDTH;
  const height = options.height ?? DEFAULT_HEIGHT;
  const padding = options.padding ?? DEFAULT_PADDING;

  const n = points.length;
  if (n === 0) return emptyGeometry(width, height, true);

  const values = points.map((p) => p.views);
  const known = values.filter((v): v is number => v != null);
  if (known.length === 0) return emptyGeometry(width, height, true);

  const innerW = width - padding * 2;
  const innerH = height - padding * 2;
  const baseline = height - padding;

  const min = Math.min(...known);
  const max = Math.max(...known);
  const range = max - min;

  const xAt = (i: number): number => (n === 1 ? width / 2 : padding + (i / (n - 1)) * innerW);
  const yAt = (v: number): number => {
    // A flat series (range 0) sits on the centre line rather than the top or bottom.
    const norm = range === 0 ? 0.5 : (v - min) / range;
    return padding + (1 - norm) * innerH;
  };

  // Split into contiguous runs of known points; a `null` flushes the current run.
  const runs: { x: number; y: number }[][] = [];
  let run: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i += 1) {
    const v = values[i];
    if (v == null) {
      if (run.length) runs.push(run);
      run = [];
      continue;
    }
    run.push({ x: r(xAt(i)), y: r(yAt(v)) });
  }
  if (run.length) runs.push(run);

  const lines: string[] = [];
  const areas: string[] = [];
  const dots: { x: number; y: number }[] = [];
  for (const runPoints of runs) {
    if (runPoints.length < 2) {
      dots.push(runPoints[0]);
      continue;
    }
    const line = runPoints.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x} ${pt.y}`).join(' ');
    lines.push(line);
    const first = runPoints[0];
    const last = runPoints[runPoints.length - 1];
    areas.push(`${line} L${last.x} ${r(baseline)} L${first.x} ${r(baseline)} Z`);
  }

  // The most-recent known point gets the emphasis dot ("you are here").
  const lastRun = runs[runs.length - 1];
  const endPoint = lastRun ? lastRun[lastRun.length - 1] : null;

  return {
    width,
    height,
    lines,
    areas,
    dots,
    endPoint,
    hasLine: lines.length > 0,
    allNull: false,
  };
}
