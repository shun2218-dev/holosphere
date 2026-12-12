/**
 * Game & Category Trends — how hololive's stream *mix* shifts over time.
 *
 * Every stream is attributed to a single **primary category** (the first tag
 * drawn from the controlled `STREAM_CATEGORIES` vocabulary, falling back to
 * `other`). Single-category attribution keeps the stacked total honest: the
 * stack height of a bucket equals its stream count, so a stream is never
 * double-counted across bands.
 *
 * Pure and deterministic — bucketing is by the Japan calendar (`../buckets.ts`), so
 * results don't drift with the runner's timezone. Streams with an unparseable
 * `startedAt` are skipped; buckets come back sorted ascending and empty
 * intervals are omitted (the chart shows observed activity, not a dense axis).
 */
import { bucketKey, bucketStart, type Granularity } from '../buckets';
import type { Stream, StreamFacts } from '../types';
import { isStreamCategory, STREAM_CATEGORIES, type StreamCategory } from './tags';

export type { Granularity };

export type CategoryMetric = 'streams' | 'minutes';

/**
 * Stable, brand-aligned color per category. Each series is *also* labeled in the
 * legend and the screen-reader table, so color is never the only channel that
 * distinguishes a band (colorblind-safe by construction).
 */
export const CATEGORY_COLORS: Record<StreamCategory, string> = {
  game: '#e879f9', // fuchsia-400
  singing_stream: '#38bdf8', // sky-400
  cover: '#818cf8', // indigo-400
  original: '#a78bfa', // violet-400
  dance: '#22d3ee', // cyan-400 — adjacent to the singing hues without reading as one of them
  chatting: '#fbbf24', // amber-400
  '3d': '#34d399', // emerald-400
  asmr: '#f472b6', // pink-400
  shorts: '#fb923c', // orange-400
  other: '#94a3b8', // slate-400
};

/**
 * The groups on `/tags`, from the bottom of the chart to the top. `rest` is every
 * category that isn't one of the others.
 */
export const CATEGORY_GROUPS = ['game', 'chatting', 'singing_stream', 'shorts', 'rest'] as const;

export type CategoryGroup = (typeof CATEGORY_GROUPS)[number];

/** Any band a trend chart can show. */
export type TrendCategory = StreamCategory | CategoryGroup;

const isNamedGroup = (category: string): boolean =>
  category !== 'rest' && (CATEGORY_GROUPS as readonly string[]).includes(category);

/** The categories in `rest`, in their usual order. */
export const REST_CATEGORIES: readonly StreamCategory[] = STREAM_CATEGORIES.filter(
  (category) => !isNamedGroup(category),
);

/** Approved colours. Neighbours are too alike to tell apart without `GROUP_SEPARATOR`. */
export const CATEGORY_GROUP_COLORS: Record<CategoryGroup, string> = {
  game: '#8fe3ff',
  chatting: '#4fa3d9',
  singing_stream: '#c9b6ff',
  shorts: '#6e6bd6',
  rest: '#3a4766',
};

/** Behind the grouped chart, and between its bands. The same as `--hs-page`. */
export const GROUP_SEPARATOR = '#0b1226';

/** Around `rest`, which is only about 2:1 against the page. The same as `--hs-muted`. */
export const GROUP_OUTLINE = '#c3cde2';

/** Short, human-friendly label for a category id (the raw ids are snake_case). */
export const CATEGORY_LABELS: Record<StreamCategory, string> = {
  game: 'Game',
  singing_stream: 'Singing',
  cover: 'Cover',
  original: 'Original',
  dance: 'Dance',
  chatting: 'Chatting',
  '3d': '3D',
  asmr: 'ASMR',
  shorts: 'Shorts',
  other: 'Other',
};

/**
 * The primary category of a stream: the first tag that is a known category
 * (canonicalised to lower-case), else `other`. The category vocabulary is
 * lower-case, so `toLowerCase()` yields the canonical id.
 *
 * Takes only the `tags` slice, so callers holding a lean projection of a stream
 * (e.g. the talent page's recent-uploads rows) can use it without inventing the
 * columns they don't have.
 */
export function primaryCategory(stream: Pick<Stream, 'tags'>): StreamCategory {
  for (const tag of stream.tags) {
    if (isStreamCategory(tag)) return tag.toLowerCase() as StreamCategory;
  }
  return 'other';
}

export interface CategoryTrendBucket<C extends TrendCategory = StreamCategory> {
  /** Sortable bucket key, e.g. "2024-03" (month) or "2024" (year). */
  key: string;
  /** The bucket's first Japan calendar date, at 00:00 UTC (`../buckets.ts`). */
  start: string;
  /** Total streams in the bucket (== sum of `counts`). */
  total: number;
  /** Total live-minutes in the bucket (== sum of `minutes`). */
  totalMinutes: number;
  /** Per-category stream counts (primary attribution). */
  counts: Record<C, number>;
  /** Per-category live-minutes (primary attribution). */
  minutes: Record<C, number>;
}

export interface CategoryTrends<C extends TrendCategory = StreamCategory> {
  granularity: Granularity;
  /** The ones that occur, from the bottom of the chart to the top. */
  categories: C[];
  /** Buckets sorted ascending by key; empty intervals omitted. */
  buckets: CategoryTrendBucket<C>[];
  /** Largest stacked stream-count across buckets — y-scale for the streams metric. */
  maxTotalStreams: number;
  /** Largest stacked live-minutes across buckets — y-scale for the minutes metric. */
  maxTotalMinutes: number;
}

/**
 * A trend set with no observations — what the page renders while the nightly
 * `category_trends` snapshot is absent (#190). The chart already shows its
 * "not enough data" state for fewer than two buckets, so this is the honest
 * stand-in for "not computed yet", never a fabricated flat line.
 */
export function emptyCategoryTrends(granularity: Granularity): CategoryTrends {
  return { granularity, categories: [], buckets: [], maxTotalStreams: 0, maxTotalMinutes: 0 };
}

function zeroRecord(): Record<StreamCategory, number> {
  return Object.fromEntries(STREAM_CATEGORIES.map((c) => [c, 0])) as Record<StreamCategory, number>;
}

/** A bucket of any chart: it may lack categories that the chart doesn't show. */
export interface TrendBucket extends Omit<CategoryTrendBucket, 'counts' | 'minutes'> {
  counts: Readonly<Partial<Record<TrendCategory, number>>>;
  minutes: Readonly<Partial<Record<TrendCategory, number>>>;
}

/** What the chart draws: all ten categories, or the groups. */
export interface ChartTrends extends Omit<CategoryTrends, 'categories' | 'buckets'> {
  categories: readonly TrendCategory[];
  buckets: readonly TrendBucket[];
}

/** Read the per-category value for a bucket under the chosen metric. */
export function bucketCategoryValue(
  bucket: TrendBucket,
  category: TrendCategory,
  metric: CategoryMetric,
): number {
  return (metric === 'streams' ? bucket.counts[category] : bucket.minutes[category]) ?? 0;
}

/** Read a bucket's stacked total under the chosen metric. */
export function bucketTotal(bucket: TrendBucket, metric: CategoryMetric): number {
  return metric === 'streams' ? bucket.total : bucket.totalMinutes;
}

/**
 * A length of 0 means unknown, so streams without any minutes have an unknown
 * airtime. Without streams, it really is 0. If only some lengths are unknown, the
 * minutes are too low, and nothing here can tell.
 */
export function isUnknownTime(streams: number, minutes: number): boolean {
  return streams > 0 && minutes <= 0;
}

function groupValues(values: Readonly<Record<string, number>>): Record<CategoryGroup, number> {
  const grouped = { game: 0, chatting: 0, singing_stream: 0, shorts: 0, rest: 0 };
  for (const [category, value] of Object.entries(values)) {
    grouped[isNamedGroup(category) ? (category as CategoryGroup) : 'rest'] += value;
  }
  return grouped;
}

/**
 * The same trends in the groups of `/tags`. Every value goes into exactly one
 * group, so the totals stay the same. Groups without any streams are left out.
 */
export function groupCategoryTrends(trends: CategoryTrends): CategoryTrends<CategoryGroup> {
  const buckets = trends.buckets.map((bucket) => ({
    ...bucket,
    counts: groupValues(bucket.counts),
    minutes: groupValues(bucket.minutes),
  }));
  return {
    ...trends,
    categories: CATEGORY_GROUPS.filter((group) => buckets.some((b) => b.counts[group] > 0)),
    buckets,
  };
}

/**
 * Aggregate streams into chronological buckets, split by primary category, at
 * the requested granularity. Counts and live-minutes are accumulated together
 * so the component can toggle between the two metrics without re-aggregating.
 */
export function buildCategoryTrends(
  streams: readonly StreamFacts[],
  granularity: Granularity = 'month',
): CategoryTrends {
  const buckets = new Map<string, CategoryTrendBucket>();
  const present = new Set<StreamCategory>();

  for (const stream of streams) {
    const date = new Date(stream.startedAt);
    if (Number.isNaN(date.getTime())) continue;

    const start = bucketStart(date, granularity);
    const key = bucketKey(start, granularity);
    const category = primaryCategory(stream);
    const minutes = Math.max(0, stream.durationMin);
    present.add(category);

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        start: start.toISOString(),
        total: 0,
        totalMinutes: 0,
        counts: zeroRecord(),
        minutes: zeroRecord(),
      };
      buckets.set(key, bucket);
    }

    bucket.total += 1;
    bucket.totalMinutes += minutes;
    bucket.counts[category] += 1;
    bucket.minutes[category] += minutes;
  }

  const ordered = Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
  const categories = STREAM_CATEGORIES.filter((c) => present.has(c));
  const maxTotalStreams = ordered.reduce((m, b) => Math.max(m, b.total), 0);
  const maxTotalMinutes = ordered.reduce((m, b) => Math.max(m, b.totalMinutes), 0);

  return { granularity, categories, buckets: ordered, maxTotalStreams, maxTotalMinutes };
}
