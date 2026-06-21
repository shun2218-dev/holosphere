import { describe, expect, it } from 'vitest';

import type { ReplayRacerView } from '@/db/mappers';

import {
  buildJourneySpark,
  chapterFraction,
  currentMax,
  finalValue,
  fractionToFrame,
  frameTimeMs,
  layoutValueAt,
  RACER_PALETTE,
  racerColor,
  rankRacers,
  sparkPoints,
  totalAtFrame,
  valueAt,
} from './replay-model';

const racer = (videoId: string, values: (number | null)[]): ReplayRacerView => ({
  videoId,
  title: videoId,
  values,
});

describe('racerColor', () => {
  it('is stable and wraps around the palette', () => {
    expect(racerColor(0)).toBe(RACER_PALETTE[0]);
    expect(racerColor(RACER_PALETTE.length)).toBe(RACER_PALETTE[0]);
    expect(racerColor(RACER_PALETTE.length + 1)).toBe(RACER_PALETTE[1]);
  });

  it('never returns undefined for a negative index', () => {
    expect(racerColor(-1)).toBe(RACER_PALETTE[RACER_PALETTE.length - 1]);
  });
});

describe('frameTimeMs', () => {
  const start = Date.UTC(2026, 0, 1);
  const end = Date.UTC(2026, 0, 11); // +10 days

  it('pins frame 0 to start and the last frame to end', () => {
    expect(frameTimeMs(start, end, 11, 0)).toBe(start);
    expect(frameTimeMs(start, end, 11, 10)).toBe(end);
  });

  it('interpolates fractional positions on the even grid', () => {
    expect(frameTimeMs(start, end, 11, 5)).toBe(start + (end - start) * 0.5);
    expect(frameTimeMs(start, end, 11, 2.5)).toBe(start + (end - start) * 0.25);
  });

  it('collapses a single-frame grid to the start', () => {
    expect(frameTimeMs(start, end, 1, 0)).toBe(start);
  });

  it('clamps out-of-range positions to the span', () => {
    expect(frameTimeMs(start, end, 11, -3)).toBe(start);
    expect(frameTimeMs(start, end, 11, 99)).toBe(end);
  });
});

describe('valueAt — null-safe interpolation', () => {
  it('interpolates linearly between two known frames', () => {
    expect(valueAt([100, 200], 0)).toBe(100);
    expect(valueAt([100, 200], 1)).toBe(200);
    expect(valueAt([100, 200], 0.5)).toBe(150);
  });

  it('returns null while the upload has not appeared (leading gap)', () => {
    expect(valueAt([null, null, 50], 0)).toBeNull();
    expect(valueAt([null, null, 50], 0.5)).toBeNull();
  });

  it('stays absent until the exact frame it first carries data, then pops in (no fake 0)', () => {
    // The upload first has a reading at frame 2 (50); it is still absent at 1.5, present at 2.
    expect(valueAt([null, null, 50], 1.5)).toBeNull();
    expect(valueAt([null, null, 50], 2)).toBe(50);
  });

  it('clamps beyond the last frame to the final value', () => {
    expect(valueAt([10, 20, 30], 5)).toBe(30);
  });

  it('is empty-safe', () => {
    expect(valueAt([], 0)).toBeNull();
  });

  it('layoutValueAt sinks a gap to the baseline', () => {
    expect(layoutValueAt([null, 80], 0)).toBe(0);
    expect(layoutValueAt([null, 80], 1)).toBe(80);
  });
});

describe('rankRacers', () => {
  it('orders by current value descending', () => {
    const racers = [racer('a', [10, 10]), racer('b', [30, 30]), racer('c', [20, 20])];
    expect(rankRacers(racers, 0)).toEqual([1, 2, 0]);
  });

  it('sinks absent (null) racers below present ones and breaks ties by index', () => {
    const racers = [racer('a', [null, 5]), racer('b', [5, 5]), racer('c', [null, 5])];
    // At pos 0: b is present (5), a & c are absent (null) → b first, then a, c by index.
    expect(rankRacers(racers, 0)).toEqual([1, 0, 2]);
  });

  it('reorders as the race progresses (the bar-chart-race swap)', () => {
    const racers = [racer('a', [100, 100]), racer('b', [10, 500])];
    expect(rankRacers(racers, 0)).toEqual([0, 1]); // a leads early
    expect(rankRacers(racers, 1)).toEqual([1, 0]); // b overtakes
  });
});

describe('currentMax', () => {
  it('returns the largest present value, ignoring gaps', () => {
    const racers = [racer('a', [null, 400]), racer('b', [100, 200])];
    expect(currentMax(racers, 0)).toBe(100);
    expect(currentMax(racers, 1)).toBe(400);
  });

  it('floors at 1 so width math never divides by zero', () => {
    expect(currentMax([racer('a', [null, 1])], 0)).toBe(1);
    expect(currentMax([], 0)).toBe(1);
  });
});

describe('journey sparkline', () => {
  it('sums present racers per frame', () => {
    const racers = [racer('a', [10, 20, 30]), racer('b', [null, 5, 15])];
    expect(totalAtFrame(racers, 0)).toBe(10);
    expect(totalAtFrame(racers, 1)).toBe(25);
    expect(totalAtFrame(racers, 2)).toBe(45);
  });

  it('normalizes into a 0–100 box with y inverted (peak at top)', () => {
    const racers = [racer('a', [0, 50, 100])];
    const spark = buildJourneySpark(racers, 3);
    expect(spark).toHaveLength(3);
    expect(spark[0]).toEqual({ x: 0, y: 100 }); // empty → bottom
    expect(spark[2]).toEqual({ x: 100, y: 0 }); // peak → top
    expect(spark[1].x).toBe(50);
  });

  it('returns nothing to plot for a degenerate single frame', () => {
    expect(buildJourneySpark([racer('a', [10])], 1)).toEqual([]);
  });

  it('serializes points compactly', () => {
    expect(
      sparkPoints([
        { x: 0, y: 100 },
        { x: 50.123, y: 0.5 },
      ]),
    ).toBe('0.00,100.00 50.12,0.50');
  });
});

describe('chapterFraction', () => {
  const start = Date.UTC(2026, 0, 1);
  const end = Date.UTC(2026, 0, 11);

  it('maps a chapter time to its 0–1 position on the span', () => {
    expect(chapterFraction(new Date(start).toISOString(), start, end)).toBe(0);
    expect(chapterFraction(new Date(end).toISOString(), start, end)).toBe(1);
    expect(chapterFraction(new Date(start + (end - start) * 0.5).toISOString(), start, end)).toBe(
      0.5,
    );
  });

  it('clamps out-of-range chapters and is degenerate-safe', () => {
    expect(chapterFraction(new Date(start - 1000).toISOString(), start, end)).toBe(0);
    expect(chapterFraction(new Date(end + 1000).toISOString(), start, end)).toBe(1);
    expect(chapterFraction('not-a-date', start, end)).toBe(0);
    expect(chapterFraction(new Date(start).toISOString(), start, start)).toBe(0); // zero-width span
  });
});

describe('finalValue', () => {
  it('returns the last non-null reading', () => {
    expect(finalValue([10, 20, 30])).toBe(30);
    expect(finalValue([null, 5, 9])).toBe(9);
  });

  it('skips trailing nothingness only when truly all-gap', () => {
    expect(finalValue([null, null])).toBeNull();
    expect(finalValue([])).toBeNull();
  });
});

describe('fractionToFrame', () => {
  it('rounds a fraction to the nearest integer frame', () => {
    expect(fractionToFrame(0, 11)).toBe(0);
    expect(fractionToFrame(1, 11)).toBe(10);
    expect(fractionToFrame(0.5, 11)).toBe(5);
    expect(fractionToFrame(0.51, 11)).toBe(5);
  });

  it('is single-frame-safe', () => {
    expect(fractionToFrame(0.9, 1)).toBe(0);
  });
});
