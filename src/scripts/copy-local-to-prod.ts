/**
 * Copy the local database's ingested data into the production database.
 *
 * The bulk historical backfill runs against the LOCAL Postgres (cheap, resumable,
 * easy to babysit through Gemini quota rotations); production receives the result
 * as a plain data copy — no Gemini, no YouTube API. Every row is written with an
 * UPSERT keyed on its primary key, which makes the script:
 *
 *   - **Re-runnable.** Run it mid-backfill to bring production partially up, and
 *     again after the backfill finishes — only changed/new rows matter.
 *   - **Safe alongside the 20-min incremental scheduler.** Both paths key on the
 *     same ids, so concurrent writes serialize on the row; the scheduler's dedup
 *     gate skips anything the copy already landed.
 *
 * Tables are copied in FK order (talents → streams → stream_participants →
 * tag_aliases → ingestion_failures). Participants use ON CONFLICT DO NOTHING
 * (composite PK; existing edges are kept), everything else DO UPDATE. Nothing is
 * ever deleted from the target. The fixture's sample streams (`s-001`-style ids
 * from `HOLOLIVE_DATASET`) are EXCLUDED by default so production only carries
 * real YouTube data — pass --include-fixture to copy them too.
 *
 * Usage:
 *   npx tsx src/scripts/copy-local-to-prod.ts [--dry-run] [options]
 *
 * Options:
 *   --from <env-file>   Env file holding the SOURCE POSTGRES_URL (default .env.local).
 *   --to <env-file>     Env file holding the TARGET url (default .env.production;
 *                       prefers POSTGRES_URL_NON_POOLING for a direct connection).
 *   --include-fixture   Also copy the fixture's sample streams.
 *   --batch <n>         Rows per INSERT statement (default 500).
 *   --dry-run           Show what would be copied; write nothing.
 *   --help              Show this help.
 */
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import {
  ingestionFailures,
  schema,
  streamParticipants,
  streams,
  tagAliases,
  talents,
} from '@/db/schema';

const HELP = `Copy the local database's ingested data into production (UPSERT, re-runnable).

  npx tsx src/scripts/copy-local-to-prod.ts [--dry-run] [options]

  --from <env-file>   Env file with the SOURCE POSTGRES_URL (default .env.local).
  --to <env-file>     Env file with the TARGET url (default .env.production;
                      POSTGRES_URL_NON_POOLING preferred for a direct connection).
  --include-fixture   Also copy the fixture's sample streams (excluded by default).
  --batch <n>         Rows per INSERT statement (default 500).
  --dry-run           Show what would be copied; write nothing.
  --help              Show this help.
`;

interface CliOptions {
  from: string;
  to: string;
  includeFixture: boolean;
  batchSize: number;
  dryRun: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let from = '.env.local';
  let to = '.env.production';
  let includeFixture = false;
  let batchSize = 500;
  let dryRun = false;

  const next = (i: number, flag: string): string => {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Missing value for ${flag}`);
    }
    return value;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--help':
      case '-h':
        console.log(HELP);
        process.exit(0);
        break;
      case '--from':
        from = next(i, arg);
        i += 1;
        break;
      case '--to':
        to = next(i, arg);
        i += 1;
        break;
      case '--include-fixture':
        includeFixture = true;
        break;
      case '--batch': {
        batchSize = Number.parseInt(next(i, arg), 10);
        if (!Number.isInteger(batchSize) || batchSize <= 0) {
          throw new Error('--batch must be a positive integer');
        }
        i += 1;
        break;
      }
      case '--dry-run':
        dryRun = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { from, to, includeFixture, batchSize, dryRun };
}

/** Read one env file (without touching process.env) and pick a Postgres URL. */
function urlFromEnvFile(path: string, preferNonPooling: boolean): string {
  let env: Record<string, string>;
  try {
    env = parse(readFileSync(path));
  } catch (error) {
    throw new Error(
      `Could not read env file "${path}": ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const url =
    (preferNonPooling ? env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL_UNPOOLED : undefined) ||
    env.POSTGRES_URL;
  if (!url) throw new Error(`No POSTGRES_URL found in "${path}"`);
  return url.trim();
}

/** "host:port/db" for logging — never the credentials. */
function describe(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`;
  } catch {
    return '<unparseable url>';
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** `excluded."col"` reference for multi-row upserts. */
const excluded = (column: AnyPgColumn) => sql.raw(`excluded."${column.name}"`);

type Db = NodePgDatabase<typeof schema>;

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  const sourceUrl = urlFromEnvFile(options.from, false);
  const targetUrl = urlFromEnvFile(options.to, true);
  if (sourceUrl === targetUrl) {
    throw new Error(`Source and target are the same database (${describe(sourceUrl)}) — refusing.`);
  }

  console.log(`Source: ${describe(sourceUrl)}  (${options.from})`);
  console.log(
    `Target: ${describe(targetUrl)}  (${options.to})${options.dryRun ? '  [dry run]' : ''}`,
  );

  const sourcePool = new Pool({ connectionString: sourceUrl, max: 4 });
  const targetPool = new Pool({ connectionString: targetUrl, max: 4 });
  const source: Db = drizzle(sourcePool, { schema });
  const target: Db = drizzle(targetPool, { schema });

  try {
    // ---- Read everything from the source (small column footprint; fits in memory).
    const [talentRows, streamRowsAll, participantRowsAll, aliasRows, failureRows] =
      await Promise.all([
        source.select().from(talents),
        source.select().from(streams),
        source.select().from(streamParticipants),
        source.select().from(tagAliases),
        source.select().from(ingestionFailures),
      ]);

    // Fixture sample streams are local test data, not real VODs — keep them out
    // of production unless explicitly asked for. (Fixture talents ARE the real
    // roster and are always copied.)
    const fixtureStreamIds = new Set(HOLOLIVE_DATASET.streams.map((s) => s.id));
    const streamRows = options.includeFixture
      ? streamRowsAll
      : streamRowsAll.filter((row) => !fixtureStreamIds.has(row.id));
    const copiedStreamIds = new Set(streamRows.map((row) => row.id));
    const participantRows = participantRowsAll.filter((row) => copiedStreamIds.has(row.streamId));

    const excludedStreams = streamRowsAll.length - streamRows.length;
    console.log(
      `\nPlan: ${talentRows.length} talents, ${streamRows.length} streams` +
        `${excludedStreams > 0 ? ` (${excludedStreams} fixture stream(s) excluded)` : ''}, ` +
        `${participantRows.length} participants, ${aliasRows.length} tag aliases, ` +
        `${failureRows.length} ingestion failures.`,
    );

    if (options.dryRun) {
      console.log('[dry] nothing written.');
      return;
    }

    // ---- Write in FK order, batched UPSERTs. Nothing is ever deleted.
    const copyBatched = async <T>(
      label: string,
      rows: T[],
      write: (batch: T[]) => Promise<void>,
    ): Promise<void> => {
      let done = 0;
      for (const batch of chunk(rows, options.batchSize)) {
        await write(batch);
        done += batch.length;
        if (rows.length > options.batchSize) {
          process.stdout.write(`\r  ${label}: ${done}/${rows.length}`);
        }
      }
      console.log(
        rows.length > options.batchSize
          ? `\r  ${label}: ${done}/${rows.length} ✓`
          : `  ${label}: ${done} ✓`,
      );
    };

    await copyBatched('talents', talentRows, async (batch) => {
      await target
        .insert(talents)
        .values(batch)
        .onConflictDoUpdate({
          target: talents.id,
          set: {
            name: excluded(talents.name),
            generation: excluded(talents.generation),
            debutDate: excluded(talents.debutDate),
            birthday: excluded(talents.birthday),
            color: excluded(talents.color),
            youtubeChannelId: excluded(talents.youtubeChannelId),
          },
        });
    });

    await copyBatched('streams', streamRows, async (batch) => {
      await target
        .insert(streams)
        .values(batch)
        .onConflictDoUpdate({
          target: streams.id,
          set: {
            title: excluded(streams.title),
            hostId: excluded(streams.hostId),
            startedAt: excluded(streams.startedAt),
            durationMin: excluded(streams.durationMin),
            kind: excluded(streams.kind),
            tags: excluded(streams.tags),
            rawTags: excluded(streams.rawTags),
          },
        });
    });

    await copyBatched('stream_participants', participantRows, async (batch) => {
      // Composite-PK edges: keep whatever the target already has (e.g. a fresher
      // extraction the scheduler just wrote) and only add what is missing.
      await target.insert(streamParticipants).values(batch).onConflictDoNothing();
    });

    await copyBatched('tag_aliases', aliasRows, async (batch) => {
      await target
        .insert(tagAliases)
        .values(batch)
        .onConflictDoUpdate({
          target: tagAliases.alias,
          set: {
            canonical: excluded(tagAliases.canonical),
            source: excluded(tagAliases.source),
          },
        });
    });

    await copyBatched('ingestion_failures', failureRows, async (batch) => {
      await target
        .insert(ingestionFailures)
        .values(batch)
        .onConflictDoUpdate({
          target: ingestionFailures.videoId,
          set: {
            channelId: excluded(ingestionFailures.channelId),
            reason: excluded(ingestionFailures.reason),
            attempts: excluded(ingestionFailures.attempts),
            firstSeen: excluded(ingestionFailures.firstSeen),
            lastSeen: excluded(ingestionFailures.lastSeen),
          },
        });
    });

    // ---- Verify: target row counts per table.
    console.log('\nTarget counts after copy:');
    for (const [label, table] of [
      ['talents', talents],
      ['streams', streams],
      ['stream_participants', streamParticipants],
      ['tag_aliases', tagAliases],
      ['ingestion_failures', ingestionFailures],
    ] as const satisfies ReadonlyArray<readonly [string, PgTable]>) {
      const [{ count }] = await target
        .select({ count: sql<number>`count(*)::int` })
        .from(table as never);
      console.log(`  ${label}: ${count}`);
    }
    console.log(
      '\nDone. The dashboard reflects the data on its next cached read; the 20-min',
      'scheduler keeps it fresh from here (dedup skips everything just copied).',
    );
  } finally {
    await Promise.all([sourcePool.end(), targetPool.end()]);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Copy failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
