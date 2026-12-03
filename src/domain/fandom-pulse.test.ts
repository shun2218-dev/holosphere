import { describe, expect, it } from 'vitest';

import type { FandomPulsePoint } from './analytics';
import { layoutPulse, summarizePulse } from './fandom-pulse';

const point = (
  capturedAt: string,
  viewsPerDay: number,
  contributors = 10_000,
): FandomPulsePoint => ({
  capturedAt,
  viewsPerDay,
  likesPerDay: null,
  commentsPerDay: null,
  contributors,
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
  it('compares the latest reading with the same sweep a week before', () => {
    // 15 readings 12 hours apart: the first is exactly a week before the last.
    const summary = summarizePulse(twiceDaily(15, (i) => (i === 0 ? 1_000 : i === 14 ? 1_100 : 5)));
    expect(summary?.latest.viewsPerDay).toBe(1_100);
    expect(summary?.weekEarlier?.viewsPerDay).toBe(1_000);
    expect(summary?.change).toBeCloseTo(0.1);
  });

  it('never compares the other half of the day (#419 review)', () => {
    // Day and night sweeps differ a lot. With 14 readings the oldest is 6.5 days back:
    // the other half of the day, so there is no comparison rather than a false "50% more".
    const halves = (i: number) => (i % 2 === 0 ? 20_000_000 : 30_000_000);
    const fourteen = summarizePulse(twiceDaily(14, halves));
    expect(fourteen?.weekEarlier).toBeNull();
    expect(fourteen?.change).toBeNull();
    // With 15, the same half a week earlier: no change.
    expect(summarizePulse(twiceDaily(15, halves))?.change).toBe(0);
  });

  it('allows a sweep a few hours late', () => {
    const summary = summarizePulse([
      point('2026-11-27T02:30:00Z', 100),
      point('2026-12-04T00:00:00Z', 150),
    ]);
    expect(summary?.change).toBeCloseTo(0.5);
  });

  it('makes no comparison with a reading a day off', () => {
    const summary = summarizePulse([
      point('2026-11-26T00:00:00Z', 100),
      point('2026-11-28T00:00:00Z', 100),
      point('2026-12-04T00:00:00Z', 150),
    ]);
    expect(summary?.weekEarlier).toBeNull();
  });

  it('makes no comparison when the readings counted different numbers of videos (#419 review)', () => {
    // A sweep that stopped part way covers fewer videos: its total isn't a drop.
    const partial = summarizePulse([
      point('2026-11-27T00:00:00Z', 100, 10_000),
      point('2026-12-04T00:00:00Z', 60, 8_000),
    ]);
    expect(partial?.weekEarlier).not.toBeNull();
    expect(partial?.change).toBeNull();
    // Within 10%: compared.
    const close = summarizePulse([
      point('2026-11-27T00:00:00Z', 100, 10_000),
      point('2026-12-04T00:00:00Z', 110, 9_000),
    ]);
    expect(close?.change).toBeCloseTo(0.1);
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

describe('layoutPulse', () => {
  it('spaces evenly spaced readings evenly, with no gaps', () => {
    const layout = layoutPulse(twiceDaily(15, () => 10));
    expect(layout.gaps).toEqual([]);
    expect(layout.bars[0].left).toBe(0);
    expect(layout.bars[14].left + layout.bars[14].width).toBeCloseTo(100);
    expect(layout.bars[7].left).toBeCloseTo((100 - layout.bars[7].width) / 2);
    expect(layout.labels.map((l) => l.capturedAt)).toEqual([
      layout.bars[0].point.capturedAt,
      layout.bars[14].point.capturedAt,
    ]);
  });

  it('places bars by time, shows a long stretch as a gap and dates the reading after it', () => {
    // Production once had readings from 23 October to 3 December, bunched at both ends.
    const layout = layoutPulse([
      point('2026-10-23T00:00:00Z', 10),
      point('2026-10-23T12:00:00Z', 20),
      point('2026-10-24T00:00:00Z', 10),
      point('2026-12-02T12:00:00Z', 20),
      point('2026-12-03T00:00:00Z', 30),
      point('2026-12-03T12:00:00Z', 40),
    ]);
    expect(layout.gaps).toHaveLength(1);
    expect(layout.gaps[0].width).toBeGreaterThan(80);
    expect(layout.bars[3].left).toBeGreaterThan(90);
    expect(layout.bars.map((b) => b.height)).toEqual([25, 50, 25, 50, 75, 100]);
    // The reading after the gap is too close to the last to get its own date.
    expect(layout.labels.map((l) => l.capturedAt)).toEqual([
      '2026-10-23T00:00:00Z',
      '2026-12-03T12:00:00Z',
    ]);
  });

  it('dates the reading after a gap in the middle', () => {
    const layout = layoutPulse([
      point('2026-11-01T00:00:00Z', 1),
      point('2026-11-01T12:00:00Z', 1),
      point('2026-11-15T00:00:00Z', 1),
      point('2026-11-15T12:00:00Z', 1),
      point('2026-11-30T00:00:00Z', 1),
    ]);
    expect(layout.labels.map((l) => l.capturedAt)).toContain('2026-11-15T00:00:00Z');
  });

  it('gives a reading of 0 no bar (#419 review)', () => {
    const layout = layoutPulse([
      point('2026-12-03T00:00:00Z', 0),
      point('2026-12-03T12:00:00Z', 1),
      point('2026-12-04T00:00:00Z', 1_000),
    ]);
    expect(layout.bars.map((b) => b.height)).toEqual([0, 1, 100]);
    expect(layoutPulse([point('2026-12-04T00:00:00Z', 0)]).bars[0].height).toBe(0);
  });

  it('draws one bar for one reading', () => {
    const layout = layoutPulse([point('2026-12-04T00:00:00Z', 5)]);
    expect(layout.bars).toHaveLength(1);
    expect(layout.labels).toHaveLength(1);
  });
});
