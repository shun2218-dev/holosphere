/**
 * Seed script: load the canonical fixture into Vercel Postgres.
 *
 * Run with `npm run db:seed` (after `npm run db:push`/`db:migrate`). This is a
 * standalone Node script — it intentionally does NOT import `./client` (which is
 * `server-only` and would throw outside the Next.js server graph); it builds its
 * own Drizzle client from the connection string in `.env.local`.
 *
 * The same `HOLOLIVE_DATASET` that powers the component tests and Storybook is
 * the source of truth, so the database stays equivalent to the fixtures.
 */
import { config } from 'dotenv';
import { sql } from '@vercel/postgres';
import { drizzle } from 'drizzle-orm/vercel-postgres';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { schema, streamParticipants, streams, talents } from './schema';

config({ path: '.env.local' });

async function seed(): Promise<void> {
  const db = drizzle(sql, { schema });
  const { talents: talentRows, streams: streamRows } = HOLOLIVE_DATASET;

  console.log(`Seeding ${talentRows.length} talents and ${streamRows.length} streams…`);

  // participantIds already include the host for every stream.
  const participantRows = streamRows.flatMap((s) =>
    Array.from(new Set(s.participantIds)).map((talentId) => ({
      streamId: s.id,
      talentId,
    })),
  );

  // Wrap wipe + repopulate in a single transaction so a failure can never leave
  // the database empty or half-seeded — it all commits or all rolls back.
  await db.transaction(async (tx) => {
    // Clear in FK-safe order so re-seeding is idempotent.
    await tx.delete(streamParticipants);
    await tx.delete(streams);
    await tx.delete(talents);

    await tx.insert(talents).values(
      talentRows.map((t) => ({
        id: t.id,
        name: t.name,
        generation: t.generation,
        debutDate: t.debutDate,
        color: t.color,
      })),
    );

    await tx.insert(streams).values(
      streamRows.map((s) => ({
        id: s.id,
        title: s.title,
        hostId: s.hostId,
        startedAt: new Date(s.startedAt),
        durationMin: s.durationMin,
        kind: s.kind,
        tags: s.tags,
      })),
    );

    await tx.insert(streamParticipants).values(participantRows);
  });

  console.log(`Done. Inserted ${participantRows.length} participation edges.`);
}

seed()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
