/**
 * Game & Category Trends — how hololive's stream *mix* shifts over time.
 *
 * Every stream is attributed to a single **primary category** (the first tag
 * drawn from the controlled `STREAM_CATEGORIES` vocabulary, falling back to
 * `other`). Single-category attribution keeps the stacked total honest: the
 * stack height of a bucket equals its stream count, so a stream is never
 * double-counted across bands.
 *
 * Pure and deterministic — bucketing is UTC (shared with `./timeline.ts`), so
 * results don't drift with the runner's timezone. Streams with an unparseable
 * `startedAt` are skipped; buckets come back sorted ascending and empty
 * intervals are omitted (the chart shows observed activity, not a dense axis).
 */
import { bucketKey, bucketStart, type Granularity } from '../buckets';
import type { Stream } from '../types';
import { isStreamCategory, STREAM_CATEGORIES, type StreamCategory } from './tags';

export type { Granularity };

export type CategoryMetric = 'streams' | 'minutes';

/**
 * Stable, brand-aligned color per category. Each series is *also* labeled in the
 * legend and the screen-reader table, so color is never the only channel that
 * distinguishes a band (colorblind-safe by construction).
 */
export const CATEGORY_COLORS: Record<StreamCategory, string> = {
  game: '#e879f9', // fuchsia-400 — the hero accent; "game" is the dominant category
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

export interface CategoryTrendBucket {
  /** Sortable bucket key, e.g. "2024-03" (month) or "2024" (year). */
  key: string;
  /** ISO date of the bucket start (UTC). */
  start: string;
  /** Total streams in the bucket (== sum of `counts`). */
  total: number;
  /** Total live-minutes in the bucket (== sum of `minutes`). */
  totalMinutes: number;
  /** Per-category stream counts (primary attribution). */
  counts: Record<StreamCategory, number>;
  /** Per-category live-minutes (primary attribution). */
  minutes: Record<StreamCategory, number>;
}

export interface CategoryTrends {
  granularity: Granularity;
  /** Categories that actually occur, in canonical `STREAM_CATEGORIES` order. */
  categories: StreamCategory[];
  /** Buckets sorted ascending by key; empty intervals omitted. */
  buckets: CategoryTrendBucket[];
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

/** Read the per-category value for a bucket under the chosen metric. */
export function bucketCategoryValue(
  bucket: CategoryTrendBucket,
  category: StreamCategory,
  metric: CategoryMetric,
): number {
  return metric === 'streams' ? bucket.counts[category] : bucket.minutes[category];
}

/** Read a bucket's stacked total under the chosen metric. */
export function bucketTotal(bucket: CategoryTrendBucket, metric: CategoryMetric): number {
  return metric === 'streams' ? bucket.total : bucket.totalMinutes;
}

/**
 * Aggregate streams into chronological buckets, split by primary category, at
 * the requested granularity. Counts and live-minutes are accumulated together
 * so the component can toggle between the two metrics without re-aggregating.
 */
export function buildCategoryTrends(
  streams: readonly Stream[],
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
