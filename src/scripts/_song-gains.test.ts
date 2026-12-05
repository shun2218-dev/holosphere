import { describe, expect, it } from 'vitest';

import { buildSongGains, type SongGainInput } from './_song-gains';

/** A video read on 12月4日, published long ago, with a row from 11月26日. */
const input = (overrides: Partial<SongGainInput> = {}): SongGainInput => ({
  videoId: 'v1',
  startedAt: '2024-03-22T12:00:00Z',
  viewCount: 1_500_000,
  fetchedAt: '2026-12-04T03:00:00Z',
  baseAt: '2026-11-26T03:00:00Z',
  baseViews: 1_400_000,
  ...overrides,
});

/** The sweep ran every day from `from` to `to`. */
const daily = (from: string, to: string): string[] => {
  const days: string[] = [];
  for (
    let t = Date.parse(`${from}T00:00:00Z`);
    t <= Date.parse(`${to}T00:00:00Z`);
    t += 86_400_000
  ) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
};

describe('buildSongGains', () => {
  it('counts from the last row on or before the day 7 days before the latest reading', () => {
    expect(
      buildSongGains(
        [input({ baseAt: '2026-11-27T03:00:00Z' })],
        daily('2026-11-20', '2026-12-04'),
      ),
    ).toEqual([
      {
        videoId: 'v1',
        viewsGained: 100_000,
        // The real span: 7 days, from the row's own time.
        fromAt: '2026-11-27T03:00:00.000Z',
        toAt: '2026-12-04T03:00:00.000Z',
      },
    ]);
  });

  it('carries an older row forward when the sweep read the video near the start', () => {
    // No change since 11月1日, but the sweep ran on 11月27日: the count then was the same,
    // so the span starts that day, not on 11月1日.
    const rows = buildSongGains(
      [input({ baseAt: '2026-11-01T03:00:00Z', baseViews: 1_500_000 })],
      daily('2026-10-30', '2026-12-04'),
    );
    expect(rows.map((row) => [row.viewsGained, row.fromAt])).toEqual([
      [0, '2026-11-27T00:00:00.000Z'],
    ]);
  });

  it('counts from 0 for a video published on the start day and first read after it', () => {
    // Published 11月27日 13:00, first row 11月28日 00:05 (after the cutoff, so not a base).
    const rows = buildSongGains(
      [
        input({
          startedAt: '2026-11-27T13:00:00Z',
          viewCount: 90_000,
          baseAt: null,
          baseViews: null,
        }),
      ],
      daily('2026-11-20', '2026-12-04'),
    );
    expect(rows).toEqual([
      {
        videoId: 'v1',
        viewsGained: 90_000,
        fromAt: '2026-11-27T13:00:00.000Z',
        toAt: '2026-12-04T03:00:00.000Z',
      },
    ]);
  });

  it('uses the row of a video published on the start day and read before its end', () => {
    const rows = buildSongGains(
      [
        input({
          startedAt: '2026-11-27T01:00:00Z',
          viewCount: 90_000,
          baseAt: '2026-11-27T20:00:00Z',
          baseViews: 30_000,
        }),
      ],
      [],
    );
    expect(rows.map((row) => [row.viewsGained, row.fromAt])).toEqual([
      [60_000, '2026-11-27T20:00:00.000Z'],
    ]);
  });

  it('has no gain when nothing read the video near the start of the 7 days', () => {
    // The sweep stopped from 10月25日 to 11月29日 (the real gap).
    const sweeps = [...daily('2026-10-01', '2026-10-24'), ...daily('2026-11-30', '2026-12-04')];
    const rows = buildSongGains(
      [input({ baseAt: '2026-10-20T03:00:00Z', baseViews: 1_000_000 })],
      sweeps,
    );
    expect(rows).toEqual([]);
  });

  it('allows a record up to 3 days before the start, not 4', () => {
    const at = (day: string) => input({ baseAt: `${day}T03:00:00Z` });
    // Start of the window: the end of 11月27日. No sweep days, only the row.
    expect(buildSongGains([at('2026-11-24')], [])).toHaveLength(1);
    expect(buildSongGains([at('2026-11-23')], [])).toEqual([]);
  });

  it('counts every view of a video published inside the 7 days', () => {
    const rows = buildSongGains(
      [
        input({
          startedAt: '2026-11-30T10:00:00Z',
          viewCount: 70_000,
          baseAt: null,
          baseViews: null,
        }),
      ],
      daily('2026-11-20', '2026-12-04'),
    );
    expect(rows.map((row) => row.viewsGained)).toEqual([70_000]);
  });

  it('has no gain for an old video first read inside the 7 days', () => {
    expect(
      buildSongGains([input({ baseAt: null, baseViews: null })], daily('2026-11-20', '2026-12-04')),
    ).toEqual([]);
  });

  it('never goes below 0', () => {
    const rows = buildSongGains([input({ viewCount: 1_399_000 })], []);
    expect(rows.map((row) => row.viewsGained)).toEqual([0]);
  });

  it('skips a hidden count and a video the sweep stopped reading', () => {
    expect(buildSongGains([input({ viewCount: null })], [])).toEqual([]);
    // Read on 12月4日, but the sweep has gone on to 12月10日 without it.
    expect(buildSongGains([input()], daily('2026-11-20', '2026-12-10'))).toEqual([]);
  });

  it('ignores a row from inside the window and unreadable times', () => {
    expect(buildSongGains([input({ baseAt: '2026-11-29T03:00:00Z' })], [])).toEqual([]);
    expect(buildSongGains([input({ fetchedAt: 'nope' })], [])).toEqual([]);
    expect(buildSongGains([input({ baseAt: 'nope' })], [])).toEqual([]);
  });

  it('sorts by video id', () => {
    const rows = buildSongGains([input({ videoId: 'b' }), input({ videoId: 'a' })], []);
    expect(rows.map((row) => row.videoId)).toEqual(['a', 'b']);
  });
});
