/**
 * Phase 4 — Historical data ingestion (local CLI).
 *
 * Backfills the database with a YouTube channel's past streams:
 *
 *   1. Resolve the channel's "uploads" playlist, then page through every video
 *      (`playlistItems` + `nextPageToken`).
 *   2. Hydrate each video with `videos.list` (full description, duration, the
 *      real stream start time).
 *   3. Ask Gemini to extract the *fuzzy* metadata — which roster talents took
 *      part and a handful of topical tags — while the deterministic fields (id,
 *      title, start time, duration, kind) come straight from the YouTube API.
 *   4. Validate every candidate against the SAME `streamIngestSchema` the webhook
 *      uses, then UPSERT it through `upsertStreamTx` — the shared persistence
 *      helper behind the production `ingestStream`.
 *
 * This is a standalone Node script, so — like `src/db/seed.ts` — it builds its own
 * node-postgres Drizzle client from `.env.local` rather than importing the
 * `server-only` `@/db/client`. It reuses the validation and write *logic*, not the
 * server-only plumbing, so the script and the webhook can never drift.
 *
 * Usage:
 *   npx tsx src/scripts/seed-historical.ts <channelId|@handle> [options]
 *
 * Options:
 *   --channel <id|@handle>   Channel to backfill (or pass as the first argument).
 *   --host <talentId>        Roster id that hosts this channel. Inferred from the
 *                            channel title when omitted; required if ambiguous.
 *   --limit <n>              Process at most N videos (newest first).
 *   --model <name>           Gemini model (default: env GEMINI_MODEL or the shared default).
 *   --delay <ms>             Throttle between Gemini calls (default: 1500).
 *   --dry-run                Fetch + extract + validate, but do not write to the DB.
 *   --help                   Show this help.
 *
 * Required env (.env.local): YOUTUBE_API_KEY, GEMINI_API_KEY, POSTGRES_URL.
 * Set ENV_FILE=.env.production to load a different env file (e.g. to target prod).
 *
 * Like the poll endpoint, it skips quarantined videos, records blocked, empty and
 * unusable answers in `ingestion_failures`, and checks Gemini's answers before it
 * retries a video with a marker, and after such a failure (#376). If the markers
 * can't be read or saved, or a check fails, the whole sweep stops. While a marker is
 * being saved or a check is running, no other video is sent to Gemini.
 *
 * Exit code: 1 when the run failed, even if it saved videos (saved ones stay saved,
 * so running it again is safe). It fails when a count reaches its limit:
 * MAX_YOUTUBE_FAILED=1 (#324), MAX_GEMINI_FAILED=10, MAX_QUOTA_EXHAUSTED=1 and
 * MAX_DB_FAILED=1, with the same names and defaults as
 * `scripts/jobs/incremental-ingest.sh`. It also fails when the sweep stopped early
 * for any reason, when any channel failed, when
 * an answer check failed, and when 2 or more videos failed in Gemini but none was
 * saved or invalid (#376).
 */
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { schema, streams, talents } from '@/db/schema';
import { DEFAULT_GEMINI_MODEL, resolveGeminiModel } from '@/ingestion/extract';
import { channelHostsOf } from '@/ingestion/uploader';

import {
  type BackfillContext,
  type CliOptions,
  message,
  newCounts,
  readLimits,
  runFailures,
  summaryLine,
  sweep,
} from './_seed-historical';

// Default to .env.local; set ENV_FILE=.env.production to target another DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

const DEFAULT_DELAY_MS = 1500;
/**
 * How many of each channel's most-recent uploads to backfill by default. Kept
 * small for test runs; raise it (or set the `BACKFILL_LIMIT` env) once the
 * pipeline is proven, or pass `--limit` per run.
 */
const DEFAULT_BACKFILL_LIMIT = 50;

/** Resolve the per-channel cap: explicit `--limit` > `BACKFILL_LIMIT` env > default. */
function resolveBackfillLimit(explicit: number | undefined): number {
  if (explicit !== undefined) return explicit;
  const fromEnv = Number.parseInt(process.env.BACKFILL_LIMIT ?? '', 10);
  return Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_BACKFILL_LIMIT;
}

/** Default per-channel parallelism (1 = the original sequential behaviour). */
const DEFAULT_CONCURRENCY = 1;

// --------------------------------------------------------------------------
// CLI
// --------------------------------------------------------------------------

const HELP = `Backfill YouTube channels' historical streams into Postgres.

  # one channel
  npx tsx src/scripts/seed-historical.ts <channelId|@handle> [options]
  # every talent that has a registered youtube_channel_id (host = that talent),
  # fewest-ingested channels first so an interrupted run resumes on the tail
  npx tsx src/scripts/seed-historical.ts [options]

  --channel <id|@handle>   Single channel to backfill (or pass as the first argument).
                           Omit to sweep every rostered channel.
  --host <talentId>        Roster id that hosts this channel (inferred from the title
                           if omitted; in the all-roster sweep it is the talent itself).
  --limit <n>              Per channel, process at most N newest videos
                           (default: env BACKFILL_LIMIT or ${DEFAULT_BACKFILL_LIMIT}).
  --all                    Backfill each channel's ENTIRE history (ignores --limit).
  --concurrency <n>        Extract+upsert N videos in parallel per channel
                           (default: ${DEFAULT_CONCURRENCY}; >1 ignores --delay).
  --force                  Re-extract videos already in the DB (default: skip them).
  --model <name>           Gemini model (default: env GEMINI_MODEL or ${DEFAULT_GEMINI_MODEL}).
  --delay <ms>             Throttle between Gemini calls when concurrency is 1 (default: ${DEFAULT_DELAY_MS}).
  --dry-run                Fetch + extract + validate, but do not write to the DB.
  --help                   Show this help.

  Required env (.env.local): YOUTUBE_API_KEY, GEMINI_API_KEY, POSTGRES_URL.
  Env file: defaults to .env.local; set ENV_FILE=.env.production to override.

  Skips quarantined videos and records unusable answers, like the poll endpoint. Stops
  the sweep if an answer check fails or failure markers can't be read or saved.

  Exits with 1 when a count reaches its limit (MAX_YOUTUBE_FAILED=1,
  MAX_GEMINI_FAILED=10, MAX_QUOTA_EXHAUSTED=1, MAX_DB_FAILED=1), when the sweep stopped
  early (ABORTED), when any channel or
  answer check failed, or when 2+ videos failed in Gemini and none was saved or
  invalid. Videos saved before that stay saved.
`;

function parseArgs(argv: string[]): CliOptions {
  let channel: string | undefined;
  let host: string | undefined;
  let limit: number | undefined;
  let model = resolveGeminiModel(process.env.GEMINI_MODEL);
  let delayMs = DEFAULT_DELAY_MS;
  let dryRun = false;
  let force = false;
  let all = false;
  let concurrency = DEFAULT_CONCURRENCY;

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
      case '--channel':
        channel = next(i, arg);
        i += 1;
        break;
      case '--host':
        host = next(i, arg);
        i += 1;
        break;
      case '--limit': {
        limit = Number.parseInt(next(i, arg), 10);
        if (!Number.isInteger(limit) || limit <= 0)
          throw new Error('--limit must be a positive integer');
        i += 1;
        break;
      }
      case '--model':
        model = resolveGeminiModel(next(i, arg), process.env.GEMINI_MODEL);
        i += 1;
        break;
      case '--delay': {
        delayMs = Number.parseInt(next(i, arg), 10);
        if (!Number.isInteger(delayMs) || delayMs < 0)
          throw new Error('--delay must be a non-negative integer');
        i += 1;
        break;
      }
      case '--dry-run':
        dryRun = true;
        break;
      case '--force':
        force = true;
        break;
      case '--all':
        all = true;
        break;
      case '--concurrency': {
        concurrency = Number.parseInt(next(i, arg), 10);
        if (!Number.isInteger(concurrency) || concurrency <= 0) {
          throw new Error('--concurrency must be a positive integer');
        }
        i += 1;
        break;
      }
      default:
        if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
        if (channel === undefined) channel = arg;
        else throw new Error(`Unexpected argument: ${arg}`);
    }
  }

  // `channel` may be undefined — that means "backfill every rostered channel".
  return {
    channel,
    host,
    limit,
    model,
    delayMs,
    dryRun,
    force,
    all,
    concurrency,
  };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — add it to .env.local`);
  return value;
}

/** Run the backfill, and return why it failed (empty if it succeeded). */
async function main(): Promise<string[]> {
  const options = parseArgs(process.argv.slice(2));
  // Read the limits first, so that a wrong one fails before any API call.
  const limits = readLimits(process.env);
  const youtubeApiKey = requireEnv('YOUTUBE_API_KEY');
  const geminiApiKey = requireEnv('GEMINI_API_KEY');
  const connectionString = requireEnv('POSTGRES_URL');
  const limit = options.all ? undefined : resolveBackfillLimit(options.limit);

  // Size the connection pool to the parallelism so concurrent upserts don't queue.
  const pool = new Pool({
    connectionString,
    max: Math.max(10, options.concurrency + 2),
  });
  const db = drizzle(pool, { schema });

  const counts = newCounts();
  let abortReason: string | null = null;

  try {
    // The roster is our FK universe: hosts and participants must exist in it.
    const rosterRows = await db
      .select({
        id: talents.id,
        name: talents.name,
        channelId: talents.youtubeChannelId,
      })
      .from(talents);
    if (rosterRows.length === 0) {
      throw new Error(
        'The `talents` table is empty. Run `npm run db:seed` first so hosts/participants can resolve.',
      );
    }
    const roster = new Map(rosterRows.map((row) => [row.id, row.name]));
    const rosterIds = new Set(roster.keys());
    const ctx: BackfillContext = {
      db,
      roster,
      rosterIds,
      channelHosts: channelHostsOf(
        rosterRows.map(({ id, channelId }) => ({ id, youtubeChannelId: channelId })),
      ),
      youtubeApiKey,
      geminiApiKey,
      limit,
      options,
      counts,
      abortReason: null,
    };

    // Targets: one explicit channel, or every talent that has a channel registered.
    const targets: Array<{ channel: string; host: string | undefined }> = options.channel
      ? [{ channel: options.channel, host: options.host }]
      : rosterRows
          .filter((r): r is typeof r & { channelId: string } => r.channelId !== null)
          .map((r) => ({ channel: r.channelId, host: r.id }));

    if (targets.length === 0) {
      throw new Error(
        'No channels to backfill: no talent has a youtube_channel_id. Pass a channel id/@handle, or register channel ids first.',
      );
    }

    // Resume-friendly sweep order: fewest already-ingested streams first. A run
    // that dies on the Gemini daily quota then spends the next day's quota on the
    // unfinished tail instead of re-walking completed channels' full histories
    // (`--all` re-pages everything per channel). Order is correctness-neutral —
    // dedup + idempotent upserts — and ties keep roster order (stable sort).
    if (!options.channel && targets.length > 1) {
      const countRows = await db
        .select({ hostId: streams.hostId, ingested: sql<number>`count(*)::int` })
        .from(streams)
        .groupBy(streams.hostId);
      const ingestedByHost = new Map(countRows.map((row) => [row.hostId, row.ingested]));
      const ingestedOf = (host: string | undefined): number => ingestedByHost.get(host ?? '') ?? 0;
      targets.sort((a, b) => ingestedOf(a.host) - ingestedOf(b.host));
      console.log(
        `Sweep order (fewest ingested first): ${targets
          .map((t) => `${t.host}(${ingestedOf(t.host)})`)
          .join(' ')}`,
      );
    }

    console.log(
      `Backfilling ${targets.length} channel(s), ${limit === undefined ? 'ENTIRE history' : `up to ${limit} recent upload(s)`} each, ` +
        `model "${options.model}", concurrency ${options.concurrency}` +
        `${options.dryRun ? ' (dry run)' : ''}${options.force ? ' (force re-extract)' : ''}.`,
    );

    await sweep(targets, ctx);
    abortReason = ctx.abortReason;
  } finally {
    await pool.end();
  }

  console.log(`\n${summaryLine(counts, abortReason)}`);
  return runFailures(counts, limits, abortReason);
}

main()
  .then((failures) => {
    for (const failure of failures) console.error(`ERROR: ${failure}`);
    process.exit(failures.length > 0 ? 1 : 0);
  })
  .catch((error) => {
    console.error('Historical seed failed:', message(error));
    process.exit(1);
  });
