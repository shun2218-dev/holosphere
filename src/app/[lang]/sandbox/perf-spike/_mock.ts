/**
 * SPIKE (#132, throwaway) — dense mock dataset for the Resonance Replay bar-chart-race
 * perf evaluation. NOT production code; no i18n, no theming, no real talent data.
 *
 * Goal: mirror the **delta-on-change dense history of top talents** (see
 * `docs/YOUTUBE_ANALYTICS_SPEC.md` §7 / `video_stats_history`). Each talent gets a
 * monotonic non-decreasing cumulative-views curve with realistic growth, occasional
 * **surges** (comeback spikes — the very events Resonance Replay's chapter engine will
 * detect) and **plateaus** (days with no new sample → the cumulative value simply
 * repeats, exactly what delta-on-change storage produces).
 *
 * Deterministic (seeded PRNG) so every run of the spike renders the identical race and
 * the FPS / bundle numbers are reproducible.
 */

export interface RaceTalent {
  id: string;
  name: string;
  /** Raw hex — spikes don't theme, they just need 10 distinguishable bars. */
  color: string;
}

export interface RaceDataset {
  talents: RaceTalent[];
  /** `frames[t][i]` = cumulative views of talent `i` at frame `t`. Monotonic non-decreasing. */
  frames: number[][];
  frameCount: number;
  talentCount: number;
  /** Total (talent × frame) cells the race has to chew through. */
  cellCount: number;
  /** Largest value across the whole run — a stable x-axis domain for both prototypes. */
  maxValue: number;
}

/** Clearly-fictional constellation names — never imply a real talent's real metrics. */
const TALENT_NAMES = [
  'Vega',
  'Sirius',
  'Rigel',
  'Altair',
  'Antares',
  'Capella',
  'Polaris',
  'Deneb',
  'Spica',
  'Lyra',
] as const;

const TALENT_COLORS = [
  '#38bdf8',
  '#e879f9',
  '#fbbf24',
  '#34d399',
  '#f87171',
  '#a78bfa',
  '#fb7185',
  '#4ade80',
  '#facc15',
  '#60a5fa',
] as const;

/** HSL→hex for synthetic talents beyond the named 10 (stress sweeps want N distinct bars). */
function hslToHex(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** mulberry32 — tiny deterministic PRNG so the dataset is identical run-to-run. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build the dense race dataset.
 *
 * @param frameCount 2000 "daily" samples ≈ 5.5y of daily history (the brief's "massive
 *   2,000 data points"). At 10 talents that is 20,000 cumulative-view cells.
 * @param talentCount number of simultaneous bars. Beyond the named 10 we synthesize
 *   "Star N" talents with golden-angle hues — used only by the stress sweep to push
 *   the renderers past the realistic race size (≤~15 bars) and find their boundary.
 */
export function makeRaceDataset(frameCount = 2000, talentCount = 10): RaceDataset {
  const n = Math.max(1, talentCount);
  const rand = mulberry32(0x12345);

  const talents: RaceTalent[] = Array.from({ length: n }, (_, i) => ({
    id: `t${i}`,
    name: i < TALENT_NAMES.length ? TALENT_NAMES[i] : `Star ${i + 1}`,
    color: i < TALENT_COLORS.length ? TALENT_COLORS[i] : hslToHex((i * 137.5) % 360, 70, 60),
  }));

  // Per-talent generative parameters: a baseline daily-view velocity, plus surge state.
  const baseVelocity = Array.from({ length: n }, () => 800 + rand() * 9000);
  const cumulative = new Array<number>(n).fill(0);
  // Seed each talent at a different point in their journey so the race has an order
  // to shuffle from frame 0 (otherwise everyone starts tied at zero).
  for (let i = 0; i < n; i++) cumulative[i] = Math.floor(rand() * 250_000);

  const frames: number[][] = new Array(frameCount);
  let maxValue = 0;

  // Active surge multipliers, decaying back to 1 — a "comeback" burst of daily views.
  const surge = new Array<number>(n).fill(1);

  for (let t = 0; t < frameCount; t++) {
    const row = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      // Random chance to kick off a surge (rare) or end on a plateau day (uploader idle).
      const roll = rand();
      if (roll > 0.992)
        surge[i] = 3 + rand() * 6; // comeback spike begins
      else surge[i] = 1 + (surge[i] - 1) * 0.95; // decay toward baseline

      const plateau = rand() > 0.9; // ~10% of days: no new sample → delta-on-change repeat
      const dailyDelta = plateau ? 0 : Math.floor(baseVelocity[i] * surge[i] * (0.5 + rand()));

      cumulative[i] += dailyDelta;
      row[i] = cumulative[i];
      if (cumulative[i] > maxValue) maxValue = cumulative[i];
    }
    frames[t] = row;
  }

  return {
    talents,
    frames,
    frameCount,
    talentCount: n,
    cellCount: frameCount * n,
    maxValue,
  };
}
