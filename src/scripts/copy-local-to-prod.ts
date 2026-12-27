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
 * Tables are copied in FK order (talents → streams → video_stats_history →
 * talent_milestones → stream_participants → tag_aliases → ingestion_failures →
 * analytics_snapshots). Participants and video_stats_history
 * use ON CONFLICT DO NOTHING (composite PKs whose rows are immutable once written;
 * existing rows are kept); everything else DO UPDATE. Nothing is ever deleted from
 * the target — this is an additive UPSERT, so only the INSERT order matters (parents
 * before children); there is no TRUNCATE/DELETE pass to order. The one exception is the
 * channel Fuwawa and Mococo share (#532): its videos get the host, kind and owners of
 * `@/data/shared-channel`, so an old local row can't undo `repair-shared-channel.ts`.
 * The fixture's sample
 * streams (`s-001`-style ids from `HOLOLIVE_DATASET`) are EXCLUDED by default so
 * production only carries real YouTube data — pass --include-fixture to copy them too.
 * FK-child rows that reference an excluded stream are skipped (video_stats_history) or
 * have their nullable stream link dropped (talent_milestones) so a FK is never violated.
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
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import {
  analyticsSnapshots,
  ingestionFailures,
  schema,
  streamParticipants,
  streams,
  tagAliases,
  talentMilestones,
  talents,
  videoStatsHistory,
} from '@/db/schema';
import { COLLAB_SNAPSHOT_KEYS } from '@/domain/collab/collab-snapshot';

import { copySharedStream, isSharedChannelRow } from './_copy-shared-channel';
import { describe, urlFromEnvFile } from './_db-env';
import { METRICS_SWEEPS_KEY } from './_sweep-log';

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
    const [
      talentRows,
      streamRowsAll,
      participantRowsAll,
      aliasRows,
      failureRows,
      historyRowsAll,
      milestoneRowsAll,
      snapshotRowsAll,
    ] = await Promise.all([
      source.select().from(talents),
      source.select().from(streams),
      source.select().from(streamParticipants),
      source.select().from(tagAliases),
      source.select().from(ingestionFailures),
      source.select().from(videoStatsHistory),
      source.select().from(talentMilestones),
      source.select().from(analyticsSnapshots),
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
    // The shared channel's videos are copied apart, with their participants (#532).
    const sharedStreamRows = streamRows.filter(isSharedChannelRow);
    const sharedParticipants = new Map<string, typeof participantRows>(
      sharedStreamRows.map((row) => [row.id, []]),
    );
    for (const row of participantRows) sharedParticipants.get(row.streamId)?.push(row);

    // FK-child tables keyed on a stream id: a row pointing at a stream we are NOT
    // copying (an excluded fixture stream) would violate the FK on INSERT. Drop such
    // history rows; for milestones keep the celebration but null its (nullable,
    // ON DELETE SET NULL) stream link. analytics_snapshots needs no such filter — it
    // keys on nothing.
    const historyRows = historyRowsAll.filter((row) => copiedStreamIds.has(row.videoId));
    // The metrics sweep's run log (#412) records the runs against *this* database. The local
    // one would overwrite production's record of which days its sweep measured. The collab
    // view's snapshots (#490) are skipped too: they are built for the database's own roster
    // and streams, and production's nightly job builds its own.
    const snapshotRows = snapshotRowsAll.filter(
      (row) => row.key !== METRICS_SWEEPS_KEY && !COLLAB_SNAPSHOT_KEYS.includes(row.key),
    );
    const milestoneRows = milestoneRowsAll.map((row) =>
      row.streamId !== null && !copiedStreamIds.has(row.streamId)
        ? { ...row, streamId: null }
        : row,
    );

    const excludedStreams = streamRowsAll.length - streamRows.length;
    const excludedHistory = historyRowsAll.length - historyRows.length;
    console.log(
      `\nPlan: ${talentRows.length} talents, ${streamRows.length} streams` +
        `${excludedStreams > 0 ? ` (${excludedStreams} fixture stream(s) excluded)` : ''}, ` +
        `${participantRows.length} participants, ${aliasRows.length} tag aliases, ` +
        `${failureRows.length} ingestion failures,\n` +
        `      ${historyRows.length} video_stats_history` +
        `${excludedHistory > 0 ? ` (${excludedHistory} excluded)` : ''}, ` +
        `${milestoneRows.length} talent_milestones, ` +
        `${snapshotRows.length} analytics_snapshots.`,
    );

    if (options.dryRun) {
      console.log('[dry] nothing written.');
      return;
    }

    // ---- Write in FK order, batched UPSERTs. Nothing is ever deleted,
    // except the wrong owner of a shared channel's video.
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

    await copyBatched(
      'streams',
      streamRows.filter((row) => !isSharedChannelRow(row)),
      async (batch) => {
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
      },
    );

    await copyBatched('streams (shared channel)', sharedStreamRows, async (batch) => {
      for (const row of batch) {
        await target.transaction((tx) =>
          copySharedStream(tx, row, sharedParticipants.get(row.id) ?? []),
        );
      }
    });

    await copyBatched('video_stats_history', historyRows, async (batch) => {
      // Append-only time-series: a given (video_id, captured_at) snapshot is
      // immutable, so keep whatever the target already has and only add what is missing.
      await target.insert(videoStatsHistory).values(batch).onConflictDoNothing();
    });

    await copyBatched('talent_milestones', milestoneRows, async (batch) => {
      await target
        .insert(talentMilestones)
        .values(batch)
        .onConflictDoUpdate({
          target: [talentMilestones.talentId, talentMilestones.kind],
          set: {
            label: excluded(talentMilestones.label),
            streamId: excluded(talentMilestones.streamId),
            value: excluded(talentMilestones.value),
            achievedAt: excluded(talentMilestones.achievedAt),
            computedAt: excluded(talentMilestones.computedAt),
          },
        });
    });

    await copyBatched(
      'stream_participants',
      participantRows.filter((row) => !sharedParticipants.has(row.streamId)),
      async (batch) => {
        // Composite-PK edges: keep whatever the target already has (e.g. a fresher
        // extraction the scheduler just wrote) and only add what is missing.
        await target.insert(streamParticipants).values(batch).onConflictDoNothing();
      },
    );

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

    await copyBatched('analytics_snapshots', snapshotRows, async (batch) => {
      // One keyed JSONB row per macro aggregate; the source is the freshest curated
      // value, so overwrite the target's payload + provenance timestamp.
      await target
        .insert(analyticsSnapshots)
        .values(batch)
        .onConflictDoUpdate({
          target: analyticsSnapshots.key,
          set: {
            payload: excluded(analyticsSnapshots.payload),
            computedAt: excluded(analyticsSnapshots.computedAt),
          },
        });
    });

    // ---- Verify: target row counts per table.
    console.log('\nTarget counts after copy:');
    for (const [label, table] of [
      ['talents', talents],
      ['streams', streams],
      ['video_stats_history', videoStatsHistory],
      ['talent_milestones', talentMilestones],
      ['stream_participants', streamParticipants],
      ['tag_aliases', tagAliases],
      ['ingestion_failures', ingestionFailures],
      ['analytics_snapshots', analyticsSnapshots],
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
