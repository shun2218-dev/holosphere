/**
 * Seed script: load the canonical fixture into Vercel Postgres.
 *
 * Run with `npm run db:seed` (after `npm run db:push`/`db:migrate`). This is a
 * standalone Node script — it intentionally does NOT import `./client` (which is
 * `server-only` and would throw outside the Next.js server graph); it builds its
 * own Drizzle client from the connection string in `.env.local`. Set
 * `ENV_FILE=.env.production` (e.g. `npm run db:seed:prod`) to target another DB.
 *
 * The same `HOLOLIVE_DATASET` that powers the component tests and Storybook is
 * the source of truth, so the database stays equivalent to the fixtures.
 */
import { config } from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { schema, streamParticipants, streams, talents } from './schema';

// Default to .env.local; set ENV_FILE=.env.production to target the prod DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

async function seed(): Promise<void> {
  // Standalone Node script: connect over TCP via node-postgres (works against a
  // local/CI Postgres and against Vercel Postgres' pooled connection string).
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  const db = drizzle(pool, { schema });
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
        nameJp: t.nameJp ?? null,
        generation: t.generation,
        debutDate: t.debutDate,
        birthday: t.birthday,
        color: t.color,
        youtubeChannelId: t.youtubeChannelId ?? null,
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
