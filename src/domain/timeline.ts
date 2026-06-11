import { bucketKey, bucketStart, type Granularity } from './buckets';
import type { StreamKind } from './types';

export type { Granularity };

/**
 * The minimal stream shape the timeline consumes. A full `Stream` satisfies it,
 * but pages should pass ONLY these fields to the (client) timeline component —
 * at tens of thousands of streams, serializing whole `Stream` rows into the
 * page payload is what once bloated the prerendered HTML to ~26MB.
 */
export interface TimelineStream {
  /** ISO datetime the stream started. */
  startedAt: string;
  kind: StreamKind;
  tags: readonly string[];
}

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
}

export interface Timeline {
  granularity: Granularity;
  buckets: TimeBucket[];
  /** Largest `total` across buckets — handy for normalizing bar heights. */
  maxTotal: number;
}

/**
 * Match streams against a set of selected tags using OR semantics: a stream is
 * kept if it carries *any* selected tag. An empty selection matches everything.
 */
export function filterStreamsByTags<T extends { tags: readonly string[] }>(
  streams: readonly T[],
  selected: readonly string[],
): T[] {
  if (selected.length === 0) return [...streams];
  const wanted = new Set(selected);
  return streams.filter((s) => s.tags.some((tag) => wanted.has(tag)));
}

/**
 * Distinct tags across the dataset, in a deterministic order.
 *
 * Sorted by code point, NOT `localeCompare`: this runs during the client
 * component's SSR *and* its hydration, and `localeCompare` follows the
 * runtime's locale — a ja-JP browser collates the Japanese tags differently
 * from the en server, which reordered the filter chips and threw a hydration
 * mismatch on every visit once real (Japanese) tags entered the dataset.
 */
export function collectTags(streams: readonly { tags: readonly string[] }[]): string[] {
  const set = new Set<string>();
  for (const s of streams) for (const t of s.tags) set.add(t);
  return Array.from(set).sort();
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
  streams: readonly Pick<TimelineStream, 'startedAt' | 'kind'>[],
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
      };
      buckets.set(key, bucket);
    }

    bucket.total += 1;
    if (stream.kind === 'collab') bucket.collab += 1;
    else bucket.solo += 1;
  }

  const ordered = Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
  const maxTotal = ordered.reduce((max, b) => Math.max(max, b.total), 0);

  return { granularity, buckets: ordered, maxTotal };
}
