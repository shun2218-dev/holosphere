/**
 * SPIKE (#132, throwaway) — a tiny rolling FPS meter shared by both prototypes so the
 * Recharts and Canvas races are measured with the *identical* method (apples-to-apples).
 *
 * Pure: feed it `performance.now()` timestamps; it returns the frame rate over a sliding
 * window. No React, no DOM — the component owns the rAF loop and the overlay.
 */
export class FpsMeter {
  private readonly stamps: number[] = [];
  private readonly windowMs: number;

  constructor(windowMs = 1000) {
    this.windowMs = windowMs;
  }

  /** Record a frame at `now` (ms) and return the current FPS over the window (0 until warm). */
  tick(now: number): number {
    this.stamps.push(now);
    const cutoff = now - this.windowMs;
    while (this.stamps.length > 0 && this.stamps[0] < cutoff) this.stamps.shift();
    if (this.stamps.length < 2) return 0;
    const span = now - this.stamps[0];
    if (span <= 0) return 0;
    // (frames - 1) intervals over the elapsed span → frames per second.
    return ((this.stamps.length - 1) * 1000) / span;
  }
}

/**
 * The honest cross-renderer metric: **time to produce one rendered frame**.
 *
 * rAF-callback rate caps at the display's 60Hz and (for Recharts, which renders
 * concurrently) keeps reading 60 even when commits lag — so it overcounts. Per-frame
 * *render cost* in ms is renderer-agnostic: Canvas times its synchronous `draw`, Recharts
 * times a `flushSync` commit. Max sustainable FPS = min(60, 1000 / avg-cost).
 */
export interface CostSummary {
  /** Number of timed frames in the sample. */
  n: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  /** Frames-per-second the renderer can sustain given its average cost, capped at 60. */
  maxFps: number;
}

export type SpikeStats = CostSummary & { label: string; bars: number };

/** The profiler reads `window.__spikeStats()` to pull a precise cost sample off the page. */
export type SpikeWindow = Window & { __spikeStats?: () => SpikeStats };

const round2 = (x: number): number => Math.round(x * 100) / 100;

export function summarizeCosts(costs: number[]): CostSummary {
  if (costs.length === 0) return { n: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, maxFps: 0 };
  const sorted = [...costs].sort((a, b) => a - b);
  const avg = costs.reduce((s, c) => s + c, 0) / costs.length;
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    n: costs.length,
    avgMs: round2(avg),
    p50Ms: round2(at(0.5)),
    p95Ms: round2(at(0.95)),
    maxFps: Math.min(60, Math.round(1000 / Math.max(avg, 0.0001))),
  };
}
