import 'server-only';

import { asc } from 'drizzle-orm';
import { cacheLife, cacheTag } from 'next/cache';

import type { FandomDataset, Stream, Talent } from '@/domain/types';

import { db } from './client';
import { toStream, toTalent } from './mappers';
import { streams, talents } from './schema';
import { STREAMS_TAG, TALENTS_TAG } from './tags';

/**
 * Cached read layer for the dashboard.
 *
 * Each function is a Cache Components (`use cache`) entry point:
 *   - `cacheLife('hours')` gives ISR-style time-based revalidation — the data
 *     changes a few times a day at most, so an hourly window is appropriate.
 *   - `cacheTag(...)` lets the mutation layer invalidate precisely (per entity)
 *     via `updateTag`/`revalidateTag` instead of blowing away the whole route.
 *
 * The Drizzle query builder fully parameterizes every value, so these reads are
 * not susceptible to SQL injection. Results are mapped into the exact domain
 * models so the pure `src/domain` layer and the visual components are untouched.
 */

export async function getTalents(): Promise<Talent[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(TALENTS_TAG);

  const rows = await db.query.talents.findMany({
    orderBy: [asc(talents.debutDate), asc(talents.id)],
  });

  return rows.map(toTalent);
}

export async function getStreams(): Promise<Stream[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG);

  const rows = await db.query.streams.findMany({
    // `raw_tags` is an offline/audit-only column — written by the tag-normalization
    // batch (`src/scripts/normalize-tags.ts`), never read by the dashboard. Excluding
    // it keeps it out of the hot read path and, crucially, off this query's
    // build-time prerender, so adding offline-only columns never couples a deploy to
    // its migration landing in the DB first. The dashboard reads canonical `tags`.
    columns: { rawTags: false },
    with: { participants: { columns: { talentId: true } } },
    orderBy: [asc(streams.startedAt), asc(streams.id)],
  });

  return rows.map((row) =>
    toStream(
      row,
      row.participants.map((participant) => participant.talentId),
    ),
  );
}

/**
 * Compose the full dataset. The two cached reads are independent, so they run in
 * parallel; each still has its own cache entry and tag.
 */
export async function getDataset(): Promise<FandomDataset> {
  const [talentList, streamList] = await Promise.all([getTalents(), getStreams()]);
  return { talents: talentList, streams: streamList };
}
