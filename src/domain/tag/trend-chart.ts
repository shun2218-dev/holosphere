import {
  bucketCategoryValue,
  type CategoryMetric,
  type ChartTrends,
  type TrendCategory,
} from './category-trends';

/** The chart is drawn in a square this size, then stretched to fit its box. */
export const CHART_SIZE = 1000;

export interface TrendBand {
  category: TrendCategory;
  /** The whole band, as a closed path. */
  area: string;
  /** Its bottom edge, only where it lies on another band. */
  separator: string;
  /**
   * Its other edges, only where it has any height: the top, the ends of the chart,
   * and the bottom where nothing is below it.
   */
  outline: string;
  /** The top edge at each bucket, from 0 (the bottom) to 1. */
  tops: number[];
}

/**
 * The stacked bands, from bottom to top. A category with nothing to show for this
 * metric is left out, so the legend can't name a band that isn't there.
 */
export function buildTrendBands(trends: ChartTrends, metric: CategoryMetric): TrendBand[] {
  const { buckets } = trends;
  const last = buckets.length - 1;
  const max = metric === 'streams' ? trends.maxTotalStreams : trends.maxTotalMinutes;
  if (last < 1 || max <= 0) return [];

  const point = (index: number, value: number) =>
    `${((index / last) * CHART_SIZE).toFixed(1)},${(CHART_SIZE * (1 - value / max)).toFixed(1)}`;

  const stacked = new Array<number>(buckets.length).fill(0);
  return trends.categories.flatMap((category) => {
    const values = buckets.map((bucket) => bucketCategoryValue(bucket, category, metric));
    if (!values.some((value) => value > 0)) return [];

    const below = [...stacked];
    for (const [index, value] of values.entries()) stacked[index] += value;
    const top = stacked.map((value, index) => point(index, value));
    const bottom = below.map((value, index) => point(index, value));

    const separator: string[] = [];
    const outline: string[] = [];
    if (values[0] > 0) outline.push(`M${bottom[0]}L${top[0]}`);
    for (let index = 0; index < last; index += 1) {
      const next = index + 1;
      if (values[index] <= 0 && values[next] <= 0) continue;
      outline.push(`M${top[index]}L${top[next]}`);
      const onABand = below[index] > 0 || below[next] > 0;
      (onABand ? separator : outline).push(`M${bottom[index]}L${bottom[next]}`);
    }
    if (values[last] > 0) outline.push(`M${top[last]}L${bottom[last]}`);

    return [
      {
        category,
        area: `M${[...top, ...bottom.reverse()].join('L')}Z`,
        separator: separator.join(''),
        outline: outline.join(''),
        tops: stacked.map((value) => value / max),
      },
    ];
  });
}

export interface YearTick {
  year: string;
  /** Its place across the chart, from 0 to 1. */
  at: number;
  /** Whether there is room for it on a narrow chart, and on a wide one. */
  narrow: boolean;
  wide: boolean;
}

/**
 * The smallest gaps, as a share of the chart. A label needs about 36px. A narrow
 * chart is at least 198px wide (a 320px screen, inside a card), and a wide one at
 * least 518px (from 640px).
 */
export const NARROW_GAP = 0.182;
export const WIDE_GAP = 0.07;

/**
 * One label where each year starts. If they are too close together, the later one
 * stays, so a short first year gives way to the first full one.
 */
export function buildYearTicks(buckets: ChartTrends['buckets']): YearTick[] {
  const last = Math.max(1, buckets.length - 1);
  const years = buckets.flatMap(({ key }, index) => {
    const year = key.slice(0, 4);
    return year === buckets[index - 1]?.key.slice(0, 4) ? [] : [{ year, at: index / last }];
  });

  const thatFit = (gap: number) => {
    const kept = new Set<string>();
    let next = Number.POSITIVE_INFINITY;
    for (const { year, at } of years.toReversed()) {
      if (next - at < gap) continue;
      kept.add(year);
      next = at;
    }
    return kept;
  };
  const narrow = thatFit(NARROW_GAP);
  const wide = thatFit(WIDE_GAP);

  return years
    .map((tick) => ({ ...tick, narrow: narrow.has(tick.year), wide: wide.has(tick.year) }))
    .filter((tick) => tick.narrow || tick.wide);
}
