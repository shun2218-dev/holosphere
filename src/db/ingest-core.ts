/**
 * Driver-agnostic persistence for an ingested stream.
 *
 * This module deliberately does **not** import `server-only` or `./client`, so it
 * is safe to use from any context — the Next.js server graph (via `ingestStream`)
 * *and* standalone Node scripts (e.g. `src/scripts/seed-historical.ts`) that
 * build their own Drizzle client. It contains the single source of truth for
 * *how* a stream is written; the caller owns *where* (which connection/transaction)
 * it is written. See `ingestStream` for the trust-boundary wrapper and the
 * rationale behind the transactional shape.
 */
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import type { Stream } from '@/domain/types';

import { type schema, streamParticipants, streams } from './schema';

/**
 * The transaction handle Drizzle passes to a `transaction()` callback. Derived
 * here from the node-postgres database type so this module stays free of the
 * `server-only` `./client`; the handle from `@/db/client`'s `transaction()` is
 * the same shape and is assignable to it.
 */
export type StreamUpsertTx = Parameters<
  Parameters<NodePgDatabase<typeof schema>['transaction']>[0]
>[0];

/**
 * UPSERT a stream and replace its participation edges, on the caller's `tx`.
 *
 *   1. UPSERT the stream row (`onConflictDoUpdate` on the `id` primary key) so a
 *      replayed write updates in place instead of erroring on a duplicate.
 *   2. Replace this stream's participation edges wholesale — delete the existing
 *      rows for `stream_id`, then insert the validated, de-duplicated set.
 *
 * Both steps run on the single `tx` the caller provides, so atomicity is the
 * caller's transaction: a failure at any step rolls the whole thing back, never
 * leaving a stream with a stale/partial participant set or orphaned edges. Every
 * value is bound as a query parameter, so untrusted input cannot alter the SQL.
 * The caller is responsible for having validated `input` (see `streamIngestSchema`).
 */
export async function upsertStreamTx(tx: StreamUpsertTx, input: Stream): Promise<void> {
  const startedAt = new Date(input.startedAt);

  // De-duplicate defensively; the composite PK would reject dupes anyway.
  const participantRows = Array.from(new Set(input.participantIds)).map((talentId) => ({
    streamId: input.id,
    talentId,
  }));

  await tx
    .insert(streams)
    .values({
      id: input.id,
      title: input.title,
      description: input.description ?? null,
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
        description: input.description ?? null,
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
}
