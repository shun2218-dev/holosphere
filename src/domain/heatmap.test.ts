import { describe, expect, it } from 'vitest';

import { type ActivityHeatmap, buildActivityHeatmap, summarizeHeatmap } from './heatmap';
import type { Stream } from './types';

const make = (id: string, startedAt: string, durationMin = 60): Stream => ({
  id,
  title: id,
  hostId: 'x',
  startedAt,
  durationMin,
  kind: 'solo',
  participantIds: ['x'],
  tags: [],
});

const cell = (h: ActivityHeatmap, weekday: number, hour: number) =>
  h.cells.find((c) => c.weekday === weekday && c.hour === hour)!;

describe('buildActivityHeatmap', () => {
  it('produces a dense 7×24 grid even with no data', () => {
    const h = buildActivityHeatmap([]);
    expect(h.cells).toHaveLength(168);
    expect(h.maxStreamCount).toBe(0);
    expect(h.maxLiveMinutes).toBe(0);
    expect(h.utcOffsetMinutes).toBe(540);
  });

  it('buckets by JST wall-clock by default (Mon 00:00 UTC → Mon 09:00 JST)', () => {
    // 2024-01-01 is a Monday.
    const h = buildActivityHeatmap([make('a', '2024-01-01T00:00:00Z')]);
    expect(cell(h, 0, 9).streamCount).toBe(1);
  });

  it('rolls the day forward across the JST boundary', () => {
    // Mon 20:00 UTC + 9h = Tue 05:00 JST.
    const h = buildActivityHeatmap([make('a', '2024-01-01T20:00:00Z')]);
    expect(cell(h, 1, 5).streamCount).toBe(1);
    expect(cell(h, 0, 20).streamCount).toBe(0);
  });

  it('honours a custom utc offset', () => {
    const h = buildActivityHeatmap([make('a', '2024-01-01T20:00:00Z')], { utcOffsetMinutes: 0 });
    expect(cell(h, 0, 20).streamCount).toBe(1);
  });

  it('accumulates stream count and live-minutes, tracking maxima', () => {
    const h = buildActivityHeatmap(
      [make('a', '2024-01-01T00:00:00Z', 30), make('b', '2024-01-01T00:30:00Z', 90)],
      { utcOffsetMinutes: 0 },
    );
    expect(cell(h, 0, 0)).toMatchObject({ streamCount: 2, liveMinutes: 120 });
    expect(h.maxStreamCount).toBe(2);
    expect(h.maxLiveMinutes).toBe(120);
  });

  it('skips streams with an unparseable start time', () => {
    const h = buildActivityHeatmap([make('a', 'not-a-date')]);
    expect(h.maxStreamCount).toBe(0);
  });
});

describe('summarizeHeatmap', () => {
  /** A grid from `[weekday, hour, count]` triples. */
  const grid = (counts: [number, number, number][]): ActivityHeatmap => {
    const h = buildActivityHeatmap([]);
    for (const [weekday, hour, count] of counts) cell(h, weekday, hour).streamCount = count;
    h.maxStreamCount = Math.max(0, ...counts.map(([, , count]) => count));
    return h;
  };

  it('names the hour when it is the busiest on every weekday', () => {
    const counts: [number, number, number][] = [];
    for (let weekday = 0; weekday < 7; weekday += 1) {
      counts.push([weekday, 22, 10 + weekday], [weekday, 12, 3]);
    }
    const summary = summarizeHeatmap(grid(counts));
    expect(summary.sameBusiestHour).toBe(22);
    expect(summary.busiestWeekdays).toEqual([6]);
    expect(summary.weekdayTotals).toEqual([13, 14, 15, 16, 17, 18, 19]);
  });

  it('falls back to the busiest cell when the days differ', () => {
    const counts: [number, number, number][] = [];
    for (let weekday = 0; weekday < 7; weekday += 1) counts.push([weekday, 22, 5]);
    counts[5] = [5, 13, 9];
    const summary = summarizeHeatmap(grid(counts));
    expect(summary.sameBusiestHour).toBeNull();
    expect(summary.busiestCell).toMatchObject({ weekday: 5, hour: 13, streamCount: 9 });
    expect(summary.busiestWeekdays).toEqual([5]);
  });

  it('has no common hour when a weekday ties two hours (#419 review)', () => {
    const counts: [number, number, number][] = [];
    for (let weekday = 0; weekday < 7; weekday += 1) counts.push([weekday, 22, 10]);
    // Monday is as busy at 21:00 as at 22:00: 22:00 isn't its busiest hour alone.
    counts.push([0, 21, 10]);
    const summary = summarizeHeatmap(grid(counts));
    expect(summary.sameBusiestHour).toBeNull();
    expect(summary.busiestCell).not.toBeNull();
  });

  it('has no common hour when a weekday has no streams', () => {
    const summary = summarizeHeatmap(grid([[0, 22, 4]]));
    expect(summary.sameBusiestHour).toBeNull();
    expect(summary.busiestWeekdays).toEqual([0]);
  });

  it('names every weekday that ties for the most, and the earlier cell (#419 review)', () => {
    const summary = summarizeHeatmap(
      grid([
        [2, 20, 6],
        [4, 21, 6],
      ]),
    );
    expect(summary.busiestWeekdays).toEqual([2, 4]);
    expect(summary.busiestCell).toMatchObject({ weekday: 2, hour: 20 });
  });

  it('is empty for an empty grid', () => {
    expect(summarizeHeatmap(buildActivityHeatmap([]))).toEqual({
      weekdayTotals: [0, 0, 0, 0, 0, 0, 0],
      busiestWeekdays: [],
      sameBusiestHour: null,
      busiestCell: null,
    });
  });
});
