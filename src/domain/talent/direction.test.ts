import { describe, expect, it } from 'vitest';

import type { CategoryTrendBucket } from '../tag/category-trends';
import type { StreamCategory } from '../tag/tags';
import { buildDirection } from './direction';

const year = (
  key: number,
  counts: Partial<Record<StreamCategory, number>>,
): CategoryTrendBucket => {
  const all = {
    game: 0,
    singing_stream: 0,
    cover: 0,
    original: 0,
    dance: 0,
    chatting: 0,
    '3d': 0,
    asmr: 0,
    shorts: 0,
    other: 0,
    ...counts,
  };
  const total = Object.values(all).reduce((sum, n) => sum + n, 0);
  return { key: `${key}`, start: '', total, totalMinutes: 0, counts: all, minutes: all };
};

/** A real talent's history (music, game, chatting, shorts, other). */
const REAL = [
  [3, 58, 5, 0, 1],
  [8, 167, 16, 0, 10],
  [25, 279, 31, 2, 32],
  [16, 240, 18, 3, 15],
  [16, 186, 18, 13, 20],
  [24, 221, 36, 55, 48],
  [14, 277, 38, 21, 55],
  [22, 165, 33, 19, 41],
].map(([cover, game, chatting, shorts, other], i) =>
  year(2019 + i, { cover, game, chatting, shorts, other }),
);
const OCTOBER = '2026-10-25T00:00:00.000Z';

describe('buildDirection', () => {
  it('gives every year a share of that year’s own videos', () => {
    const direction = buildDirection(REAL, [OCTOBER]);
    expect(direction?.years).toEqual([2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]);
    const music = direction?.rows.find((row) => row.group === 'music');
    expect(music?.shares.at(-1)).toBeCloseTo((22 / 280) * 100);
    expect(music?.shares.at(-2)).toBeCloseTo((14 / 405) * 100);
    expect(music?.max).toBe(music?.shares.at(-1));
  });

  it('names the first kind that is clearly at its highest', () => {
    expect(buildDirection(REAL, [OCTOBER])?.highest).toEqual({ group: 'music', since: 2019 });
  });

  it('adds up singing, covers, originals and dance, and the small kinds', () => {
    const direction = buildDirection(
      [
        year(2025, {
          singing_stream: 1,
          cover: 2,
          original: 3,
          dance: 4,
          '3d': 5,
          asmr: 3,
          other: 2,
        }),
      ],
      ['2025-12-01T00:00:00.000Z'],
    );
    expect(direction?.rows.map((row) => [row.group, row.shares[0]])).toEqual([
      ['music', 50],
      ['other', 50],
    ]);
  });

  it('shows no share for a missing year or one with few videos, never 0%', () => {
    const direction = buildDirection(
      [year(2022, { game: 40 }), year(2024, { game: 2 }), year(2025, { game: 20 })],
      ['2025-12-01T00:00:00.000Z'],
    );
    expect(direction?.years).toEqual([2022, 2023, 2024, 2025]);
    expect(direction?.rows[0].shares).toEqual([100, null, null, 100]);
  });

  it('says nothing about a talent with little or no data', () => {
    expect(buildDirection([], [OCTOBER])).toBeNull();
    expect(buildDirection([year(2026, { game: 9 })], [OCTOBER])).toBeNull();
    expect(
      buildDirection(
        [year(2025, { game: 9 }), year(2026, { game: 3 })],
        ['2025-12-01T00:00:00.000Z', OCTOBER],
      ),
    ).toBeNull();
  });

  it('ends at the newest year with enough videos, dated by its own newest video', () => {
    // Years are Japan years (#309): 2027 starts at 15:00 UTC on New Year's Eve.
    const direction = buildDirection(
      [...REAL, year(2027, { game: 9 })],
      ['2026-12-31T15:00:00.000Z', OCTOBER, '2026-12-31T14:59:59.000Z', '2025-12-31T00:00:00.000Z'],
    );
    expect(direction?.years.at(-1)).toBe(2026);
    expect(direction?.latestAt).toBe('2026-12-31T14:59:59.000Z');
    expect(direction?.rows[0].shares.at(-1)).toBeCloseTo((22 / 280) * 100);
    // 10 videos are enough.
    expect(
      buildDirection([...REAL, year(2027, { game: 10 })], ['2027-01-20T00:00:00.000Z', OCTOBER]),
    ).toMatchObject({ latestAt: '2027-01-20T00:00:00.000Z', highest: null });
  });

  it('skips several years with few videos to find the last one to show', () => {
    const direction = buildDirection(
      [year(2023, { game: 20 }), year(2024, { game: 9 }), year(2026, { game: 1 })],
      ['2023-05-01T00:00:00.000Z', '2024-05-01T00:00:00.000Z', OCTOBER],
    );
    expect(direction).toMatchObject({ years: [2023], latestAt: '2023-05-01T00:00:00.000Z' });
  });

  describe('the summary stays silent', () => {
    const highest = (years: CategoryTrendBucket[], at = OCTOBER) =>
      buildDirection(years, [at])?.highest;
    const past = [year(2024, { game: 90, cover: 10 }), year(2025, { game: 90, cover: 10 })];

    it('early in the year', () => {
      const years = [...past, year(2026, { game: 60, cover: 40 })];
      expect(highest(years)).toEqual({ group: 'music', since: 2024 });
      expect(highest(years, '2026-06-30T00:00:00.000Z')).toBeNull();
    });

    // "From 2024 on" would include 2027, which has too few videos to compare.
    it('when a later year has too few videos to show', () => {
      const years = [...past, year(2026, { game: 60, cover: 40 })];
      const dates = [OCTOBER, '2027-01-03T00:00:00.000Z'];
      expect(buildDirection(years, [OCTOBER])?.highest).toEqual({ group: 'music', since: 2024 });
      const direction = buildDirection([...years, year(2027, { cover: 1 })], dates);
      expect(direction).toMatchObject({ years: [2024, 2025, 2026], highest: null });
    });

    it('when only Shorts are at their highest, but still shows their share', () => {
      const direction = buildDirection([...past, year(2026, { game: 60, shorts: 40 })], [OCTOBER]);
      expect(direction?.highest).toBeNull();
      expect(direction?.rows.find((row) => row.group === 'shorts')?.shares).toEqual([0, 0, 40]);
    });

    it('with fewer than three full enough years in a row', () => {
      const now = year(2026, { game: 60, cover: 40 });
      expect(highest([past[1], now])).toBeNull();
      expect(highest([past[0], year(2025, { game: 20 }), now])).toBeNull();
    });

    it('when the lead or the number of videos is too small', () => {
      expect(highest([...past, year(2026, { game: 895, cover: 105 })])).toBeNull();
      expect(highest([...past, year(2026, { game: 22, cover: 9 })])).toBeNull();
    });

    // [songs, all videos] for 2024, 2025 and 2026.
    it.each<[string, [number, number][], boolean]>([
      [
        'exactly 1 point',
        [
          [28, 100],
          [28, 100],
          [29, 100],
        ],
        true,
      ],
      [
        'exactly 1 point, with different totals',
        [
          [30, 120],
          [50, 200],
          [104, 400],
        ],
        true,
      ],
      [
        'just under, with different totals',
        [
          [30, 120],
          [50, 200],
          [2599, 10000],
        ],
        false,
      ],
      [
        'just under one year only',
        [
          [10, 100],
          [2801, 10000],
          [29, 100],
        ],
        false,
      ],
    ])('unless the lead is at least 1 point: %s', (_, counts, expected) => {
      const years = counts.map(([cover, all], i) => year(2024 + i, { cover, game: all - cover }));
      expect(highest(years)).toEqual(expected ? { group: 'music', since: 2024 } : null);
    });

    it('when only the mixed group is at its highest', () => {
      expect(highest([...past, year(2026, { game: 80, cover: 5, other: 30 })])).toBeNull();
    });
  });
});
