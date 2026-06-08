import type { Stream } from './types';

export type Granularity = 'day' | 'week' | 'month' | 'year';

export interface TimeBucket {
  /**
   * Sortable bucket key, e.g. "2024-03-18" (day/week-start), "2024-03" (month),
   * or "2024" (year).
   */
  key: string;
  /** ISO date of the bucket start (UTC). */
  start: string;
  total: number;
  solo: number;
  collab: number;
  streamIds: string[];
}

export interface Timeline {
  granularity: Granularity;
  buckets: TimeBucket[];
  /** Largest `total` across buckets — handy for normalizing bar heights. */
  maxTotal: number;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** Start-of-day in UTC for the given instant. */
function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Monday-based start-of-week in UTC (ISO week convention). */
function startOfUtcWeek(d: Date): Date {
  const day = startOfUtcDay(d);
  const weekday = (day.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  day.setUTCDate(day.getUTCDate() - weekday);
  return day;
}

function bucketStart(date: Date, granularity: Granularity): Date {
  switch (granularity) {
    case 'day':
      return startOfUtcDay(date);
    case 'week':
      return startOfUtcWeek(date);
    case 'month':
      return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    case 'year':
      return new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  }
}

function bucketKey(start: Date, granularity: Granularity): string {
  const y = start.getUTCFullYear();
  const m = pad(start.getUTCMonth() + 1);
  if (granularity === 'year') return `${y}`;
  if (granularity === 'month') return `${y}-${m}`;
  return `${y}-${m}-${pad(start.getUTCDate())}`;
}

/**
 * Match streams against a set of selected tags using OR semantics: a stream is
 * kept if it carries *any* selected tag. An empty selection matches everything.
 */
export function filterStreamsByTags(
  streams: readonly Stream[],
  selected: readonly string[],
): Stream[] {
  if (selected.length === 0) return [...streams];
  const wanted = new Set(selected);
  return streams.filter((s) => s.tags.some((tag) => wanted.has(tag)));
}

/** Distinct tags across the dataset, sorted alphabetically. */
export function collectTags(streams: readonly Stream[]): string[] {
  const set = new Set<string>();
  for (const s of streams) for (const t of s.tags) set.add(t);
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/**
 * Aggregate streams into chronological buckets at the requested granularity.
 *
 * Pure and deterministic; all date math is UTC so results don't drift with the
 * runner's timezone. Streams with an unparseable `startedAt` are skipped. Buckets
 * come back sorted ascending by start; empty intervals are omitted (the timeline
 * shows observed activity, not a dense calendar axis).
 */
export function buildTimeline(
  streams: readonly Stream[],
  granularity: Granularity = 'week',
): Timeline {
  const buckets = new Map<string, TimeBucket>();

  for (const stream of streams) {
    const date = new Date(stream.startedAt);
    if (Number.isNaN(date.getTime())) continue;

    const start = bucketStart(date, granularity);
    const key = bucketKey(start, granularity);

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        start: start.toISOString(),
        total: 0,
        solo: 0,
        collab: 0,
        streamIds: [],
      };
      buckets.set(key, bucket);
    }

    bucket.total += 1;
    if (stream.kind === 'collab') bucket.collab += 1;
    else bucket.solo += 1;
    bucket.streamIds.push(stream.id);
  }

  const ordered = Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
  const maxTotal = ordered.reduce((max, b) => Math.max(max, b.total), 0);

  return { granularity, buckets: ordered, maxTotal };
}
