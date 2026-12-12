/**
 * Reads and writes the failure markers in `ingestion_failures` (see `./quarantine`).
 * The poll endpoint and `seed-historical.ts` share these statements, so both count
 * a failure the same way (#376).
 *
 * Like `./quarantine`, this is free of `server-only` and `@/db/client`: the caller
 * passes its own database.
 */
import { eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { ingestionFailures, type schema } from '@/db/schema';

type Db = NodePgDatabase<typeof schema>;

/** The recorded failures of each of these videos that has a marker. */
export async function readFailureAttempts(
  db: Db,
  videoIds: string[],
): Promise<Map<string, number>> {
  if (videoIds.length === 0) return new Map();
  const rows = await db
    .select({ videoId: ingestionFailures.videoId, attempts: ingestionFailures.attempts })
    .from(ingestionFailures)
    .where(inArray(ingestionFailures.videoId, videoIds));
  return new Map(rows.map((row) => [row.videoId, row.attempts]));
}

/**
 * Add 1 to a video's failure count, or add its marker. Throws if it can't be saved.
 * The database does the adding, so overlapping runs don't lose a failure. Each call
 * adds 1, so this isn't idempotent.
 */
export async function recordFailure(
  db: Db,
  videoId: string,
  channelId: string,
  reason: string,
): Promise<void> {
  // Postgres text can't contain NUL, so one would make this write fail every time.
  const cleanReason = reason.replaceAll('\0', '');
  await db
    .insert(ingestionFailures)
    .values({ videoId, channelId, reason: cleanReason })
    .onConflictDoUpdate({
      target: ingestionFailures.videoId,
      set: {
        attempts: sql`${ingestionFailures.attempts} + 1`,
        reason: cleanReason,
        lastSeen: sql`now()`,
      },
    });
}

/** Remove a video's marker, once it is saved. Throws if that fails. */
export async function clearFailure(db: Db, videoId: string): Promise<void> {
  await db.delete(ingestionFailures).where(eq(ingestionFailures.videoId, videoId));
}
