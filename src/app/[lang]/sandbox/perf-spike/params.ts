/**
 * SPIKE (#132, throwaway) — read the stress-sweep knobs from the URL so one build drives
 * every data point: `?bars=40&frames=2000`. SSR-safe (returns defaults when `window` is
 * absent) so the prerendered Canvas route hydrates without a mismatch.
 */
export interface RaceParams {
  bars: number;
  frames: number;
}

export const DEFAULT_RACE_PARAMS: RaceParams = { bars: 10, frames: 2000 };

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const n = raw == null ? Number.NaN : Number.parseInt(raw, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function readRaceParams(): RaceParams {
  if (typeof window === 'undefined') return DEFAULT_RACE_PARAMS;
  const q = new URLSearchParams(window.location.search);
  return {
    bars: clampInt(q.get('bars'), DEFAULT_RACE_PARAMS.bars, 1, 400),
    frames: clampInt(q.get('frames'), DEFAULT_RACE_PARAMS.frames, 2, 5000),
  };
}
