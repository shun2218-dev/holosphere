/**
 * Restore the LOCAL database from PRODUCTION (read-only on prod, UPSERT into local).
 *
 * This is the mirror image of `copy-local-to-prod.ts`, hardened for the recovery
 * direction so it can NEVER write to production:
 *
 *   - SOURCE defaults to `.env.production` and is only ever READ (plain SELECTs).
 *   - TARGET defaults to `.env.local` and is the ONLY thing written. A hard guard
 *     refuses to run unless the target host is local (localhost / 127.0.0.1 / ::1),
 *     so a mis-set `--to` can't turn this into a prod write.
 *   - Talents are read with an EXPLICIT column list that omits `name_jp`: that
 *     column only exists on the `feature/i18n-talent-names` branch's schema and is
 *     NOT yet migrated on production, so selecting it would 42703. The local
 *     `name_jp` values are preserved (never inserted, never in the UPDATE set).
 *   - Every row is an UPSERT keyed on its primary key; nothing is ever deleted from
 *     the target, so the restore is additive and re-runnable.
 *
 * Usage:
 *   npx tsx src/scripts/copy-prod-to-local.ts [--dry-run] [options]
 *
 * Options:
 *   --from <env-file>   Env file holding the SOURCE url (default .env.production;
 *                       prefers POSTGRES_URL_NON_POOLING for a direct connection).
 *   --to <env-file>     Env file holding the TARGET url (default .env.local).
 *                       The target MUST be a local database.
 *   --batch <n>         Rows per INSERT statement (default 500).
 *   --dry-run           Read the source and print counts/plan; write nothing.
 *   --help              Show this help.
 */
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';

import {
  ingestionFailures,
  schema,
  streamParticipants,
  streams,
  tagAliases,
  talents,
} from '@/db/schema';

const HELP = `Restore the LOCAL database from PRODUCTION (read-only on prod, UPSERT into local).

  npx tsx src/scripts/copy-prod-to-local.ts [--dry-run] [options]

  --from <env-file>   Env file with the SOURCE url (default .env.production;
                      POSTGRES_URL_NON_POOLING preferred for a direct connection).
  --to <env-file>     Env file with the TARGET url (default .env.local). MUST be local.
  --batch <n>         Rows per INSERT statement (default 500).
  --dry-run           Read the source and print counts/plan; write nothing.
  --help              Show this help.
`;

interface CliOptions {
  from: string;
  to: string;
  batchSize: number;
  dryRun: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let from = '.env.production';
  let to = '.env.local';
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

  return { from, to, batchSize, dryRun };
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

const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Hard safety guard: this script must only ever WRITE to a local database. Reading
 * from a remote prod source is fine; writing to a remote target is forbidden.
 */
function assertLocalTarget(url: string): void {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error('Refusing to run: target URL is unparseable.');
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Refusing to write: target host "${host}" is not local. ` +
        `This script only ever writes to a local database (localhost/127.0.0.1). ` +
        `If you meant to copy local→prod, use copy-local-to-prod.ts instead.`,
    );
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

  const sourceUrl = urlFromEnvFile(options.from, true);
  const targetUrl = urlFromEnvFile(options.to, false);
  if (sourceUrl === targetUrl) {
    throw new Error(`Source and target are the same database (${describe(sourceUrl)}) — refusing.`);
  }
  // The one rule that makes this script safe: the target is always local.
  assertLocalTarget(targetUrl);

  console.log(`Source (read-only): ${describe(sourceUrl)}  (${options.from})`);
  console.log(
    `Target (writes):     ${describe(targetUrl)}  (${options.to})${
      options.dryRun ? '  [dry run]' : ''
    }`,
  );

  const sourcePool = new Pool({ connectionString: sourceUrl, max: 4 });
  const targetPool = new Pool({ connectionString: targetUrl, max: 4 });
  const source: Db = drizzle(sourcePool, { schema });
  const target: Db = drizzle(targetPool, { schema });

  try {
    // ---- Read everything from the source. Talents use an explicit column list so
    // we never SELECT `name_jp` (absent on production until its migration lands).
    const [talentRows, streamRows, participantRows, aliasRows, failureRows] = await Promise.all([
      source
        .select({
          id: talents.id,
          name: talents.name,
          generation: talents.generation,
          debutDate: talents.debutDate,
          birthday: talents.birthday,
          color: talents.color,
          youtubeChannelId: talents.youtubeChannelId,
        })
        .from(talents),
      source.select().from(streams),
      source.select().from(streamParticipants),
      source.select().from(tagAliases),
      source.select().from(ingestionFailures),
    ]);

    console.log(
      `\nSource has: ${talentRows.length} talents, ${streamRows.length} streams, ` +
        `${participantRows.length} participants, ${aliasRows.length} tag aliases, ` +
        `${failureRows.length} ingestion failures.`,
    );

    if (options.dryRun) {
      console.log('[dry] read-only — nothing written to the local database.');
      return;
    }

    // ---- Write in FK order, batched UPSERTs. Nothing is ever deleted from local.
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

    // Talents: never write `name_jp` and never include it in the UPDATE set, so the
    // local Japanese names we seeded survive the restore untouched.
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

    // ---- Verify: local row counts per table.
    console.log('\nLocal counts after restore:');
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
  } finally {
    await Promise.all([sourcePool.end(), targetPool.end()]);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Restore failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
