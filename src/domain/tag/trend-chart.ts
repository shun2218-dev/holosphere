import {
  bucketCategoryValue,
  type CategoryMetric,
  type ChartTrends,
  isUnknownTime,
  type TrendCategory,
} from './category-trends';

/** The chart is drawn in a square this size, then stretched to fit its box. */
export const CHART_SIZE = 1000;

/** The scale's numbers, from 0 up. Each is exactly on its grid line. */
export interface TrendAxis {
  /** The top of the chart, at or above the highest total. */
  max: number;
  ticks: number[];
}

/**
 * Two to five grid lines with round steps (1, 2, 2.5 or 5 times a power of ten), so
 * no number needs more than two significant digits. Streams have whole steps. `max` is
 * in the chart's unit: hours for airtime, or 1 without any values.
 */
export function buildTrendAxis(trends: ChartTrends, metric: CategoryMetric): TrendAxis {
  const highest = metric === 'streams' ? trends.maxTotalStreams : trends.maxTotalMinutes / 60;
  if (highest <= 0) return { max: 1, ticks: [0, 1] };

  const smallest = highest / 4;
  const power = 10 ** Math.floor(Math.log10(smallest));
  // The tolerance is for rounding errors, such as 0.3 / 0.1 being just under 3.
  const step =
    [1, 2, 2.5, 5, 10]
      .map((size) => size * power)
      .find(
        (size) => size >= smallest * (1 - 1e-9) && (metric === 'minutes' || Number.isInteger(size)),
      ) ?? 10 * power;
  const steps = Math.ceil(highest / step - 1e-9);
  return { max: steps * step, ticks: Array.from({ length: steps + 1 }, (_, i) => i * step) };
}

/** A place across the chart, in buckets, and the bucket whose values it has. */
interface Place {
  x: number;
  index: number;
}

/**
 * The places to join up, in separate runs. A bucket whose airtime is all unknown isn't
 * in any run, because a dip to 0 there would be a lie. The buckets beside it reach half
 * way towards it, so even one on its own can be seen.
 */
function knownRuns({ buckets }: ChartTrends, metric: CategoryMetric): Place[][] {
  const last = buckets.length - 1;
  const runs: Place[][] = [];
  let run: Place[] | undefined;
  for (const [index, { total, totalMinutes }] of buckets.entries()) {
    if (metric === 'minutes' && isUnknownTime(total, totalMinutes)) {
      run?.push({ x: index - 0.5, index: index - 1 });
      run = undefined;
      continue;
    }
    if (!run) {
      run = index > 0 ? [{ x: index - 0.5, index }] : [];
      runs.push(run);
    }
    run.push({ x: index, index });
  }
  return last < 1 ? [] : runs;
}

export interface TrendBand {
  category: TrendCategory;
  /** The whole band, as closed paths: one, or one on each side of every gap. */
  area: string;
  /** Its bottom edge, only where it lies on another band. */
  separator: string;
  /**
   * Its other edges, only where it has any height: the top, the ends of the chart and
   * of its gaps, and the bottom where nothing is below it.
   */
  outline: string;
  /** The top edge at each bucket, from 0 (the bottom) to 1. Null in a gap. */
  tops: (number | null)[];
}

/**
 * The stacked bands, from bottom to top. A category with nothing to show for this
 * metric is left out, so the legend can't name a band that isn't there.
 */
export function buildTrendBands(trends: ChartTrends, metric: CategoryMetric): TrendBand[] {
  const { buckets } = trends;
  const last = buckets.length - 1;
  const max = buildTrendAxis(trends, metric).max * (metric === 'minutes' ? 60 : 1);
  const runs = knownRuns(trends, metric);
  const known = new Set(runs.flat().map(({ index }) => index));

  const point = (x: number, value: number) =>
    `${((x / last) * CHART_SIZE).toFixed(1)},${(CHART_SIZE * (1 - value / max)).toFixed(1)}`;

  const stacked = new Array<number>(buckets.length).fill(0);
  return trends.categories.flatMap((category) => {
    const values = buckets.map((bucket) => bucketCategoryValue(bucket, category, metric));
    if (runs.length === 0 || !values.some((value) => value > 0)) return [];

    const below = [...stacked];
    for (const [index, value] of values.entries()) stacked[index] += value;

    const area: string[] = [];
    const separator: string[] = [];
    const outline: string[] = [];
    for (const run of runs) {
      const top = run.map(({ x, index }) => point(x, stacked[index]));
      const bottom = run.map(({ x, index }) => point(x, below[index]));
      const value = (at: number) => values[run[at].index];
      const end = run.length - 1;

      if (value(0) > 0) outline.push(`M${bottom[0]}L${top[0]}`);
      for (let at = 0; at < end; at += 1) {
        const next = at + 1;
        if (value(at) <= 0 && value(next) <= 0) continue;
        outline.push(`M${top[at]}L${top[next]}`);
        const onABand = below[run[at].index] > 0 || below[run[next].index] > 0;
        (onABand ? separator : outline).push(`M${bottom[at]}L${bottom[next]}`);
      }
      if (value(end) > 0) outline.push(`M${top[end]}L${bottom[end]}`);
      area.push(`M${[...top, ...bottom.reverse()].join('L')}Z`);
    }

    return [
      {
        category,
        area: area.join(''),
        separator: separator.join(''),
        outline: outline.join(''),
        tops: stacked.map((value, index) => (known.has(index) ? value / max : null)),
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
 * The smallest gaps, as a share of the chart. A label needs about 36px. Charts are
 * narrowest on a talent's page: 182px on a 320px screen, and 502px on a 640px screen,
 * where the wide gap starts.
 */
export const NARROW_GAP = 0.2;
export const WIDE_GAP = 0.072;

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
