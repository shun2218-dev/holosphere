import { describe, expect, it } from 'vitest';

import type { Stream } from '../types';
import { buildCategoryTrends, groupCategoryTrends } from './category-trends';
import {
  buildTrendAxis,
  buildTrendBands,
  buildYearTicks,
  NARROW_GAP,
  WIDE_GAP,
} from './trend-chart';

let id = 0;
const make = (month: string, tag: string, count = 1, durationMin = 60): Stream[] =>
  Array.from({ length: count }, () => ({
    id: `s${id++}`,
    title: '',
    hostId: 'x',
    startedAt: `${month}-10T00:00:00Z`,
    durationMin,
    kind: 'solo',
    participantIds: ['x'],
    tags: [tag],
  }));

const grouped = (...streams: Stream[][]) =>
  groupCategoryTrends(buildCategoryTrends(streams.flat(), 'month'));

describe('buildTrendBands', () => {
  it('stacks the bands from bottom to top, up to the total', () => {
    const trends = grouped(
      make('2024-01', 'game', 2),
      make('2024-01', 'cover', 2),
      make('2024-02', 'game', 1),
      make('2024-02', 'shorts', 1),
    );
    const bands = buildTrendBands(trends, 'streams');
    expect(bands.map(({ category, tops }) => [category, tops])).toEqual([
      ['game', [0.5, 0.25]],
      ['shorts', [0.5, 0.5]],
      ['rest', [1, 0.5]],
    ]);
    expect(bands[0].area).toBe('M0.0,500.0L1000.0,750.0L1000.0,1000.0L0.0,1000.0Z');
  });

  it('separates a band only from bands below it, and outlines its other edges', () => {
    const trends = grouped(
      make('2024-01', 'game', 2),
      make('2024-02', 'game', 1),
      make('2024-02', 'other', 1),
    );
    const [game, rest] = buildTrendBands(trends, 'streams');
    // Nothing is below the first band.
    expect(game.separator).toBe('');
    expect(game.outline).toContain('M0.0,1000.0L1000.0,1000.0');

    expect(rest.separator).toBe('M0.0,0.0L1000.0,500.0');
    // Its top and its right end. It has no height on the left.
    expect(rest.outline).toBe('M0.0,0.0L1000.0,0.0M1000.0,0.0L1000.0,500.0');
  });

  it('outlines all four sides of a band with nothing below it', () => {
    const [rest] = buildTrendBands(
      grouped(make('2024-01', 'other'), make('2024-02', 'other')),
      'streams',
    );
    expect(rest.separator).toBe('');
    expect(rest.outline).toBe(
      'M0.0,1000.0L0.0,0.0M0.0,0.0L1000.0,0.0M0.0,1000.0L1000.0,1000.0M1000.0,0.0L1000.0,1000.0',
    );
  });

  it('draws no line where a band has no height', () => {
    const trends = grouped(
      ...['2024-01', '2024-02', '2024-03'].map((month) => make(month, 'game')),
      make('2024-03', 'other'),
    );
    const rest = buildTrendBands(trends, 'streams')[1];
    expect(rest.outline).not.toContain('M0.0,');
    expect(rest.separator).toBe('M500.0,500.0L1000.0,500.0');
  });

  it('leaves out a category with nothing to show for this metric', () => {
    const trends = grouped(
      make('2024-01', 'game'),
      make('2024-02', 'game'),
      make('2024-02', 'shorts', 1, 0),
    );
    const shown = (metric: 'streams' | 'minutes') =>
      buildTrendBands(trends, metric).map((band) => band.category);
    expect(shown('streams')).toEqual(['game', 'shorts']);
    expect(shown('minutes')).toEqual(['game']);
  });

  it('has no bands without two buckets, or when every value is 0', () => {
    expect(buildTrendBands(grouped(), 'streams')).toEqual([]);
    expect(buildTrendBands(grouped(make('2024-01', 'game')), 'streams')).toEqual([]);
    const untimed = grouped(make('2024-01', 'game', 1, 0), make('2024-02', 'game', 1, 0));
    expect(buildTrendBands(untimed, 'minutes')).toEqual([]);
  });
});

describe('buildTrendBands, with an unknown airtime', () => {
  const months = (...minutes: number[]) =>
    grouped(...minutes.map((length, index) => make(`2026-0${index + 1}`, 'game', 1, length)));

  it('leaves a gap instead of dropping to 0, and shows a month on its own', () => {
    const [game] = buildTrendBands(months(60, 0, 120), 'minutes');
    // Each month is flat up to half way to the gap.
    expect(game.area).toBe(
      'M0.0,500.0L250.0,500.0L250.0,1000.0L0.0,1000.0Z' +
        'M750.0,0.0L1000.0,0.0L1000.0,1000.0L750.0,1000.0Z',
    );
    expect(game.outline).toContain('M250.0,500.0L250.0,1000.0');
    expect(game.outline).toContain('M750.0,1000.0L750.0,0.0');
    expect(game.tops).toEqual([0.5, null, 1]);
    // The number of streams has no gap.
    expect(buildTrendBands(months(60, 0, 120), 'streams')[0].tops).toEqual([1, 1, 1]);
  });

  it('can have gaps at both ends, and one that is longer', () => {
    const areas = (...minutes: number[]) => buildTrendBands(months(...minutes), 'minutes')[0].area;
    expect(areas(0, 60, 0)).toBe(
      'M250.0,0.0L500.0,0.0L750.0,0.0L750.0,1000.0L500.0,1000.0L250.0,1000.0Z',
    );
    expect(areas(60, 0, 0, 0, 60)).toBe(
      'M0.0,0.0L125.0,0.0L125.0,1000.0L0.0,1000.0Z' +
        'M875.0,0.0L1000.0,0.0L1000.0,1000.0L875.0,1000.0Z',
    );
  });

  it('draws a real 0 for a month without streams', () => {
    const trends = months(60, 0, 120);
    trends.buckets[1].total = 0;
    const [game] = buildTrendBands(trends, 'minutes');
    expect(game.tops).toEqual([0.5, 0, 1]);
    expect(game.area.match(/M/g)).toHaveLength(1);
  });

  it('keeps the known time of a month where only one category is unknown', () => {
    const trends = grouped(
      make('2026-01', 'game'),
      make('2026-02', 'game'),
      make('2026-02', 'shorts', 1, 0),
      make('2026-03', 'game'),
      make('2026-03', 'shorts'),
    );
    const [game, shorts] = buildTrendBands(trends, 'minutes');
    expect(game.tops).toEqual([0.5, 0.5, 0.5]);
    expect(shorts.tops).toEqual([0.5, 0.5, 1]);
  });
});

describe('buildTrendAxis', () => {
  const axis = (metric: 'streams' | 'minutes', max: number) =>
    buildTrendAxis({ ...grouped(), maxTotalStreams: max, maxTotalMinutes: max * 60 }, metric);

  it.each([
    ['minutes', 0.05, [0, 0.02, 0.04, 0.06]],
    ['minutes', 0.2, [0, 0.05, 0.1, 0.15, 0.2]],
    ['minutes', 10, [0, 2.5, 5, 7.5, 10]],
    ['minutes', 0.3, [0, 0.1, 0.2, 0.3]],
    ['streams', 1, [0, 1]],
    ['streams', 3, [0, 1, 2, 3]],
    ['streams', 10, [0, 5, 10]],
    ['streams', 9, [0, 5, 10]],
    ['streams', 16_905, [0, 5000, 10_000, 15_000, 20_000]],
  ] as const)('has round steps for %s up to %d', (metric, max, ticks) => {
    const result = axis(metric, max);
    expect(result.ticks).toHaveLength(ticks.length);
    for (const [index, tick] of ticks.entries()) {
      expect(result.ticks[index]).toBeCloseTo(tick, 10);
    }
  });

  it('never repeats or rounds a number, or leaves out the highest total', () => {
    for (let minutes = 1; minutes < 1_000_000; minutes = Math.ceil(minutes * 1.03)) {
      for (const [metric, highest] of [
        ['minutes', minutes / 60],
        ['streams', minutes],
      ] as const) {
        const { max, ticks } = axis(metric, highest);
        const written = ticks.map((tick) =>
          Number(tick.toLocaleString('en', { maximumSignificantDigits: 2, useGrouping: false })),
        );
        expect(new Set(written).size).toBe(ticks.length);
        for (const [index, tick] of ticks.entries()) expect(written[index]).toBeCloseTo(tick, 9);
        if (metric === 'streams') expect(ticks.every(Number.isInteger)).toBe(true);
        expect(ticks.length).toBeLessThanOrEqual(5);
        expect(max).toBeGreaterThanOrEqual(highest * (1 - 1e-9));
        expect(ticks.at(-1)).toBe(max);
      }
    }
  });

  it('is the scale of the bands', () => {
    const trends = grouped(make('2024-01', 'game', 9), make('2024-02', 'game', 5));
    expect(buildTrendBands(trends, 'streams')[0].tops).toEqual([0.9, 0.5]);
  });

  it('has a scale even without any values', () => {
    expect(axis('minutes', 0)).toEqual({ max: 1, ticks: [0, 1] });
  });
});

describe('buildYearTicks', () => {
  it('leaves room for a 36px label on the narrowest charts', () => {
    expect(NARROW_GAP * 182).toBeGreaterThanOrEqual(36);
    expect(WIDE_GAP * 502).toBeGreaterThanOrEqual(36);
  });

  const months = (from: number, count: number) =>
    grouped(
      ...Array.from({ length: count }, (_, index) => {
        const month = from + index;
        const name = String((month % 12) + 1).padStart(2, '0');
        return make(`${Math.floor(month / 12)}-${name}`, 'game');
      }),
    ).buckets;
  const years = (ticks: ReturnType<typeof buildYearTicks>, at: 'narrow' | 'wide') =>
    ticks.filter((tick) => tick[at]).map((tick) => tick.year);

  it('gives up a short first year, and every other year on a narrow chart', () => {
    // September 2017 to October 2026, as in the design.
    const ticks = buildYearTicks(months(2017 * 12 + 8, 110));
    expect(years(ticks, 'wide')).toEqual(
      ['2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'], // not 2017
    );
    expect(years(ticks, 'narrow')).toEqual(['2018', '2020', '2022', '2024', '2026']);
    expect(ticks[0].at).toBeCloseTo(0.0367, 4);
  });

  it('never puts two labels too close together, however long the history', () => {
    for (const count of [2, 11, 13, 30, 110, 400]) {
      const ticks = buildYearTicks(months(2017 * 12 + 8, count));
      for (const [at, gap] of [
        ['narrow', NARROW_GAP],
        ['wide', WIDE_GAP],
      ] as const) {
        const places = ticks.filter((tick) => tick[at]).map((tick) => tick.at);
        expect(places.length).toBeGreaterThan(0);
        for (const [index, place] of places.slice(1).entries()) {
          expect(place - places[index]).toBeGreaterThanOrEqual(gap);
        }
      }
    }
  });

  it('labels a year once, and nothing without buckets', () => {
    expect(buildYearTicks(months(2024 * 12, 3))).toEqual([
      { year: '2024', at: 0, narrow: true, wide: true },
    ]);
    expect(buildYearTicks([])).toEqual([]);
  });
});
