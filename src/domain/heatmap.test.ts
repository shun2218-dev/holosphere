import { describe, expect, it } from 'vitest';

import { type ActivityHeatmap, buildActivityHeatmap } from './heatmap';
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
