import type { ReplayRacerView } from '@/db/mappers';

/**
 * Pure, framework-free geometry + null-safe arithmetic for the Resonance Replay surface.
 *
 * The `talent_replay` payload is deliberately strict (#133): per-racer value series + chapters +
 * the frame-grid bounds, with **no per-frame timestamps** — the grid is evenly spaced, so a
 * consumer reconstructs frame `f`'s time as `lerp(startedAt, endedAt, f / (frameCount − 1))`. This
 * module owns that reconstruction and the bar-chart-race math (interpolation between fixed frames,
 * current-value ranking, the journey sparkline, chapter placement) so the Canvas island stays a thin
 * imperative renderer and the load-bearing arithmetic is unit-tested without a browser.
 *
 * **Null-safety mirrors the engine.** A racer's `values[f]` is `null` for frames *before* the upload
 * first appears (a genuine gap — the bar has not entered the race yet), never a fabricated `0`. Once
 * non-null it stays non-null (carry-forward), so only the leading edge is a gap. Helpers here treat a
 * leading `null` as "absent" (excluded from the journey total, ranked last) and never invent a value.
 */

/** Brand-aligned palette for the racing uploads, assigned by payload rank so colours are stable. */
export const RACER_PALETTE = [
  '#38bdf8', // sky-400
  '#e879f9', // fuchsia-400 (brand accent)
  '#34d399', // emerald-400
  '#fbbf24', // amber-400
  '#f472b6', // pink-400
  '#a78bfa', // violet-400
  '#22d3ee', // cyan-400
  '#fb7185', // rose-400
  '#4ade80', // green-400
  '#facc15', // yellow-400
  '#60a5fa', // blue-400
  '#c084fc', // purple-400
] as const;

/** Stable colour for the racer at payload index `i` (wraps if there are more racers than hues). */
export function racerColor(index: number): string {
  return RACER_PALETTE[
    ((index % RACER_PALETTE.length) + RACER_PALETTE.length) % RACER_PALETTE.length
  ];
}

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

/**
 * Reconstruct frame `frame`'s wall-clock time (ms) on the evenly-spaced grid spanning
 * `[startMs, endMs]` of `frameCount` frames — the inverse of the engine's downsample. `frame` may be
 * fractional (the scrubber/animation position); a single-frame grid collapses to `startMs`.
 */
export function frameTimeMs(
  startMs: number,
  endMs: number,
  frameCount: number,
  frame: number,
): number {
  if (frameCount <= 1) return startMs;
  const f = clamp(frame, 0, frameCount - 1);
  return startMs + ((endMs - startMs) * f) / (frameCount - 1);
}

/**
 * One racer's value at fractional frame position `pos`, interpolated linearly between the two
 * bracketing integer frames. Presence is governed by the *floor* frame (`f0`): while it is still
 * `null` the upload has not appeared, so the result is `null` for the whole interval — the bar pops
 * in at the exact integer frame it first carries data (its real first value), never easing up from a
 * fabricated `0` (the engine's "null is a gap, never 0" rule, carried through to the pixels).
 */
export function valueAt(values: readonly (number | null)[], pos: number): number | null {
  if (values.length === 0) return null;
  const last = values.length - 1;
  const p = clamp(pos, 0, last);
  const f0 = Math.floor(p);
  const f1 = Math.min(f0 + 1, last);
  const a = values[f0];
  const b = values[f1];
  if (a === null) return null; // f0 is before the upload's first sample → still absent
  if (b === null) return a; // unreachable for carry-forward series, but never NaN-interpolate
  return a + (b - a) * (p - f0);
}

/** A racer's value treated for *layout* — a leading gap (`null`) sinks the bar to the baseline (0). */
export function layoutValueAt(values: readonly (number | null)[], pos: number): number {
  return valueAt(values, pos) ?? 0;
}

/**
 * Racer payload indices ordered by their current value at `pos`, descending (the live race order).
 * Absent racers (still `null`) sort to the bottom; ties (including the all-absent baseline) break by
 * payload index so the order is deterministic — no flicker between equal bars.
 */
export function rankRacers(racers: readonly ReplayRacerView[], pos: number): number[] {
  return racers
    .map((racer, index) => ({ index, value: valueAt(racer.values, pos) }))
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.index - b.index)
    .map((entry) => entry.index);
}

/** The largest present value among racers at `pos` — the race's x-axis ceiling (≥ 1 so width math is safe). */
export function currentMax(racers: readonly ReplayRacerView[], pos: number): number {
  let max = 0;
  for (const racer of racers) {
    const value = valueAt(racer.values, pos);
    if (value !== null && value > max) max = value;
  }
  return Math.max(1, max);
}

/** Total tracked views across all *present* racers at integer frame `f` (absent uploads add nothing). */
export function totalAtFrame(racers: readonly ReplayRacerView[], frame: number): number {
  let sum = 0;
  for (const racer of racers) {
    const value = racer.values[frame];
    if (value != null) sum += value;
  }
  return sum;
}

/** A point on the normalized (0–100 × 0–100) journey sparkline; y is inverted (0 = top). */
export interface SparkPoint {
  x: number;
  y: number;
}

/**
 * The talent's whole-era "journey line": total tracked views per frame, normalized into a 0–100 box
 * so it can be drawn as a single resolution-independent SVG path (`preserveAspectRatio="none"`),
 * zero chart-library bytes. Returns `[]` when there is nothing to plot (< 2 frames).
 */
export function buildJourneySpark(
  racers: readonly ReplayRacerView[],
  frameCount: number,
): SparkPoint[] {
  if (frameCount < 2) return [];
  const totals: number[] = [];
  for (let f = 0; f < frameCount; f += 1) totals.push(totalAtFrame(racers, f));
  const max = Math.max(1, ...totals);
  return totals.map((total, f) => ({
    x: (f / (frameCount - 1)) * 100,
    y: 100 - (total / max) * 100,
  }));
}

/** Serialize spark points into an SVG polyline `points` attribute (`"x,y x,y …"`), rounded for size. */
export function sparkPoints(points: readonly SparkPoint[]): string {
  return points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
}

/**
 * A chapter's horizontal position as a 0–1 fraction of the frame span, from its ISO `startedAt`.
 * Clamped to the span and degenerate-safe (returns 0 for an unparseable time or a zero-width span).
 */
export function chapterFraction(chapterStartedAt: string, startMs: number, endMs: number): number {
  const t = Date.parse(chapterStartedAt);
  if (!Number.isFinite(t) || endMs <= startMs) return 0;
  return clamp((t - startMs) / (endMs - startMs), 0, 1);
}

/** The integer frame nearest a 0–1 fraction of the span — used to seek the scrubber to a chapter. */
export function fractionToFrame(fraction: number, frameCount: number): number {
  if (frameCount <= 1) return 0;
  return Math.round(clamp(fraction, 0, 1) * (frameCount - 1));
}

/**
 * A racer's final tracked value — the last non-null reading (carry-forward ⇒ the latest count).
 * `null` only for the impossible all-gap series; used for the static "final standings" fallback.
 */
export function finalValue(values: readonly (number | null)[]): number | null {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (values[i] !== null) return values[i];
  }
  return null;
}
