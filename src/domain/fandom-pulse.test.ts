import { describe, expect, it } from 'vitest';

import type { FandomPulsePoint } from './analytics';
import { summarizePulse } from './fandom-pulse';

const point = (capturedAt: string, viewsPerDay: number): FandomPulsePoint => ({
  capturedAt,
  viewsPerDay,
  likesPerDay: null,
  commentsPerDay: null,
  contributors: 10,
});

/** `count` readings 12 hours apart, ending at 2026-12-04 00:00 UTC. */
const twiceDaily = (count: number, views: (index: number) => number) =>
  Array.from({ length: count }, (_, index) =>
    point(
      new Date(Date.UTC(2026, 11, 4) - (count - 1 - index) * 12 * 3_600_000).toISOString(),
      views(index),
    ),
  );

describe('summarizePulse', () => {
  it('compares the latest reading with the one about a week before', () => {
    // 14 readings span 6.5 days: the first is within a day of a week before.
    const summary = summarizePulse(twiceDaily(14, (i) => (i === 0 ? 1_000 : i === 13 ? 1_100 : 5)));
    expect(summary?.latest.viewsPerDay).toBe(1_100);
    expect(summary?.weekEarlier?.viewsPerDay).toBe(1_000);
    expect(summary?.change).toBeCloseTo(0.1);
  });

  it('picks the reading closest to a week before', () => {
    const summary = summarizePulse([
      point('2026-11-26T00:00:00Z', 1),
      point('2026-11-27T00:00:00Z', 200),
      point('2026-11-28T00:00:00Z', 3),
      point('2026-12-04T00:00:00Z', 100),
    ]);
    expect(summary?.weekEarlier?.capturedAt).toBe('2026-11-27T00:00:00Z');
    expect(summary?.change).toBeCloseTo(-0.5);
  });

  it('makes no comparison without a reading about a week before', () => {
    const summary = summarizePulse(twiceDaily(6, (i) => 100 + i));
    expect(summary?.weekEarlier).toBeNull();
    expect(summary?.change).toBeNull();
  });

  it('makes no comparison with a reading of 0', () => {
    const summary = summarizePulse([
      point('2026-11-27T00:00:00Z', 0),
      point('2026-12-04T00:00:00Z', 100),
    ]);
    expect(summary?.weekEarlier).not.toBeNull();
    expect(summary?.change).toBeNull();
  });

  it('has a headline from a single reading', () => {
    const summary = summarizePulse([point('2026-12-04T00:00:00Z', 42)]);
    expect(summary).toEqual({
      latest: expect.objectContaining({ viewsPerDay: 42 }),
      weekEarlier: null,
      change: null,
    });
  });

  it('is null without readings', () => {
    expect(summarizePulse([])).toBeNull();
  });
});
