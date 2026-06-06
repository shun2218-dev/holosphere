import 'server-only';

import { eq } from 'drizzle-orm';

import type { Stream } from '@/domain/types';

import { transaction } from './client';
import { streamParticipants, streams } from './schema';

/**
 * Persist an ingested stream and its participation edges.
 *
 * The whole operation runs in a single Drizzle transaction so it is atomic:
 *
 *   1. UPSERT the stream row (`onConflictDoUpdate` on the `id` primary key) so a
 *      replayed webhook updates in place instead of erroring on a duplicate.
 *   2. Replace this stream's participation edges wholesale — delete the existing
 *      rows for `stream_id`, then insert the validated, de-duplicated set.
 *
 * Doing (2) inside the same transaction as (1) is what keeps the join table
 * consistent: a failure at any step rolls the entire thing back, so we never
 * leave a stream with a stale/partial participant set or orphaned edges. The
 * delete is scoped to this `stream_id`, so other streams are untouched, and the
 * composite primary key + foreign keys on `stream_participants` enforce
 * referential integrity for every row we write.
 *
 * Every value is bound as a query parameter by the Drizzle query builder, so
 * untrusted input cannot alter the SQL. The caller is responsible for having
 * validated `input` (see `streamIngestSchema`).
 */
export async function ingestStream(input: Stream): Promise<void> {
  const startedAt = new Date(input.startedAt);

  // De-duplicate defensively; the composite PK would reject dupes anyway.
  const participantRows = Array.from(new Set(input.participantIds)).map((talentId) => ({
    streamId: input.id,
    talentId,
  }));

  await transaction(async (tx) => {
    await tx
      .insert(streams)
      .values({
        id: input.id,
        title: input.title,
        hostId: input.hostId,
        startedAt,
        durationMin: input.durationMin,
        kind: input.kind,
        tags: input.tags,
      })
      .onConflictDoUpdate({
        target: streams.id,
        set: {
          title: input.title,
          hostId: input.hostId,
          startedAt,
          durationMin: input.durationMin,
          kind: input.kind,
          tags: input.tags,
        },
      });

    await tx.delete(streamParticipants).where(eq(streamParticipants.streamId, input.id));

    if (participantRows.length > 0) {
      await tx.insert(streamParticipants).values(participantRows);
    }
  });
}
