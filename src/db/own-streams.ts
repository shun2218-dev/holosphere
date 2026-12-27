/**
 * Without `server-only`, so the nightly job can use it as well as the pages' reads.
 */
import { and, eq, inArray, or, type SQL, sql } from 'drizzle-orm';

import { isSharedChannelOwner, SHARED_CHANNEL } from '@/data/shared-channel';

import { streams } from './schema';

/**
 * The `streams` rows that are this talent's own: `isOwnVideo` in SQL. For everyone but
 * the owners of the shared channel, it is the plain host condition as before (#532).
 */
export function ownStreams(talentId: string): SQL | undefined {
  const hosted = eq(streams.hostId, talentId);
  if (!isSharedChannelOwner(talentId)) return hosted;
  return or(
    hosted,
    and(
      inArray(streams.hostId, [...SHARED_CHANNEL.owners]),
      sql`exists (select 1 from stream_participants own_sp where own_sp.stream_id = ${streams.id} and own_sp.talent_id = ${talentId})`,
    ),
  );
}
