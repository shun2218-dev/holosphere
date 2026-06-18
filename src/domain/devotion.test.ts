import { describe, expect, it } from 'vitest';

import { buildDevotionTrend } from './devotion';
import type { GrowthPoint, GrowthSeries } from './growth';

/** Build a minimal `GrowthSeries` from `[views, likes, comments]` daily triples. */
function series(
  triples: ReadonlyArray<[number | null, number | null, number | null]>,
): GrowthSeries {
  const points: GrowthPoint[] = triples.map(([views, likes, comments], i) => ({
    date: `2026-06-${String(i + 1).padStart(2, '0')}`,
    views,
    likes,
    comments,
    viewVelocity: null,
  }));
  return {
    points,
    hasData: points.length >= 2,
    videoCount: 1,
    latestViews: points.at(-1)?.views ?? null,
    viewsGained: null,
    velocityWindowDays: 7,
    spanDays: points.length,
    latestCapturedAt: null,
  };
}

describe('buildDevotionTrend', () => {
  it('returns an empty, directionless trend for an empty series', () => {
    expect(buildDevotionTrend(series([]))).toEqual({ values: [], direction: null });
  });

  it('computes combined density (likes + comments)/views per day', () => {
    const trend = buildDevotionTrend(
      series([
        [1000, 50, 10],
        [2000, 120, 40],
      ]),
    );
    expect(trend.values).toEqual([60 / 1000, 160 / 2000]);
  });

  it('leaves a gap (null, never 0) on a day with a hidden count', () => {
    const trend = buildDevotionTrend(
      series([
        [1000, 50, 10],
        [2000, null, 40], // likes hidden → density unknown that day
        [3000, 200, 60],
      ]),
    );
    expect(trend.values[1]).toBeNull();
    expect(trend.values[0]).not.toBeNull();
    expect(trend.values[2]).not.toBeNull();
  });

  it('treats a non-positive view count as a gap', () => {
    const trend = buildDevotionTrend(series([[0, 50, 10]]));
    expect(trend.values).toEqual([null]);
    expect(trend.direction).toBeNull();
  });

  it('reports "up" when the density rises beyond the flat band', () => {
    const trend = buildDevotionTrend(
      series([
        [1000, 20, 5],
        [1000, 80, 20],
      ]),
    );
    expect(trend.direction).toBe('up');
  });

  it('reports "down" when the density falls beyond the flat band', () => {
    const trend = buildDevotionTrend(
      series([
        [1000, 80, 20],
        [1000, 20, 5],
      ]),
    );
    expect(trend.direction).toBe('down');
  });

  it('reports "flat" for a change within the ±2% band', () => {
    const trend = buildDevotionTrend(
      series([
        [1000, 100, 0], // 0.10
        [1000, 101, 0], // 0.101 → +1%
      ]),
    );
    expect(trend.direction).toBe('flat');
  });

  it('is directionless when fewer than two days have a known density', () => {
    const trend = buildDevotionTrend(
      series([
        [1000, null, null],
        [2000, 100, 20],
      ]),
    );
    expect(trend.direction).toBeNull();
  });

  it('keeps only the most recent maxPoints days', () => {
    const triples = Array.from({ length: 20 }, (_, i) => [1000, i, 0] as [number, number, number]);
    const trend = buildDevotionTrend(series(triples), { maxPoints: 5 });
    expect(trend.values).toHaveLength(5);
    // Last five days: likes 15..19 over 1000 views.
    expect(trend.values).toEqual([15, 16, 17, 18, 19].map((l) => l / 1000));
  });
});
