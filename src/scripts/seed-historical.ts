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
 *   --model <name>           Gemini model (default: env GEMINI_MODEL or gemini-2.0-flash).
 *   --delay <ms>             Throttle between Gemini calls (default: 1500).
 *   --dry-run                Fetch + extract + validate, but do not write to the DB.
 *   --help                   Show this help.
 *
 * Required env (.env.local): YOUTUBE_API_KEY, GEMINI_API_KEY, POSTGRES_URL.
 * Set ENV_FILE=.env.production to load a different env file (e.g. to target prod).
 */
import { config } from 'dotenv';
import { inArray, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { streamIngestSchema } from '@/app/api/ingest/schema';
import { upsertStreamTx } from '@/db/ingest-core';
import { schema, streams, talents } from '@/db/schema';
import type { LinkBlockTalent } from '@/ingestion/_generation-links';
import { buildStreamCandidate } from '@/ingestion/candidate';
import {
  DEFAULT_GEMINI_MODEL,
  type ExtractedMetadata,
  extractStreamMetadata,
} from '@/ingestion/extract';
import { describeHardCap, type HardCapReason, HttpError, hardCapReasonOf } from '@/ingestion/retry';
import {
  fetchVideoDetails,
  listPlaylistVideoIds,
  resolveChannel,
  type VideoDetails,
} from '@/ingestion/youtube';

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

/** Run `worker` over `items` with at most `limit` in flight at once. */
async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

// --------------------------------------------------------------------------
// CLI
// --------------------------------------------------------------------------

interface CliOptions {
  /** Single channel to backfill. When omitted, every rostered channel is processed. */
  channel?: string;
  host?: string;
  limit?: number;
  /** Backfill the ENTIRE channel history (ignore `--limit`/`BACKFILL_LIMIT`). */
  all: boolean;
  model: string;
  delayMs: number;
  dryRun: boolean;
  /** Re-extract videos already in the DB (default: skip them to save Gemini cost). */
  force: boolean;
  /** How many videos to extract+upsert in parallel per channel (default 1). */
  concurrency: number;
}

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
`;

function parseArgs(argv: string[]): CliOptions {
  let channel: string | undefined;
  let host: string | undefined;
  let limit: number | undefined;
  let model = process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL;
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
        model = next(i, arg);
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

// --------------------------------------------------------------------------
// Generic helpers
// --------------------------------------------------------------------------

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// --------------------------------------------------------------------------
// Host resolution
// --------------------------------------------------------------------------

/**
 * Pick the host talent id. An explicit `--host` wins (and must exist in the
 * roster); otherwise we match the channel title against roster display names and
 * require an unambiguous single hit.
 */
function resolveHost(
  explicit: string | undefined,
  channelTitle: string,
  roster: Map<string, string>,
): string {
  if (explicit) {
    if (!roster.has(explicit)) {
      throw new Error(
        `--host "${explicit}" is not a known talent id. Known ids: ${[...roster.keys()].join(', ')}`,
      );
    }
    return explicit;
  }

  const haystack = channelTitle.toLowerCase();
  const matches = [...roster.entries()].filter(([, name]) => haystack.includes(name.toLowerCase()));
  if (matches.length === 1) return matches[0][0];

  throw new Error(
    matches.length === 0
      ? `Could not infer a host talent from channel "${channelTitle}". Pass --host <talentId>.`
      : `Channel "${channelTitle}" matched multiple talents (${matches.map(([id]) => id).join(', ')}). Pass --host <talentId>.`,
  );
}

// The Gemini extraction step (prompt + call + parse) lives in the shared
// `@/ingestion/extract` module so the backfill and the incremental webhook use
// one identical prompt — see `extractStreamMetadata`.

// --------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

type Db = NodePgDatabase<typeof schema>;

interface Counts {
  fetched: number;
  upserted: number;
  skippedExisting: number;
  skippedPreGemini: number;
  geminiFailed: number;
  invalid: number;
  dbFailed: number;
  /** Gemini 429s with no `retryAfterMs` — i.e. a hard cap (daily quota/billing). */
  quotaExhausted: number;
  /** Which of the two that hard cap was, as far as the response body said (#276). */
  hardCapReason: HardCapReason | null;
}

/**
 * After this many hard-cap Gemini 429s we conclude the run cannot continue (the
 * per-day quota is gone, or the credits are — see `describeHardCap`) and abort
 * the whole sweep rather than churning every remaining video through it.
 * Set high enough to ride out a transient burst of hard-cap 429s (which can show
 * up under load even with quota left) and only stop on genuine exhaustion — each
 * hard-cap 429 fails fast (non-retryable), so a higher bar costs little.
 */
const QUOTA_ABORT_THRESHOLD = 30;

interface BackfillContext {
  db: Db;
  roster: Map<string, string>;
  /** The whole roster, with generations, for the link-block filter (#336). */
  rosterRows: readonly LinkBlockTalent[];
  rosterIds: Set<string>;
  youtubeApiKey: string;
  geminiApiKey: string;
  /** Max recent uploads to consider per channel; `undefined` = entire history. */
  limit: number | undefined;
  options: CliOptions;
  counts: Counts;
  /** Flipped to true once Gemini hard-caps us (quota or credits) — stops the sweep. */
  aborted: boolean;
}

/**
 * Backfill one channel's most-recent `ctx.limit` uploads. `explicitHost`, when
 * given, is the deterministic roster id of the channel owner (always set in the
 * all-roster sweep); otherwise the host is inferred from the channel title.
 */
async function processChannel(
  channel: string,
  explicitHost: string | undefined,
  ctx: BackfillContext,
): Promise<void> {
  const { db, roster, rosterRows, rosterIds, youtubeApiKey, geminiApiKey, limit, options, counts } =
    ctx;
  if (ctx.aborted) return;

  const { uploadsPlaylistId, channelTitle } = await resolveChannel(channel, youtubeApiKey);
  const hostId = resolveHost(explicitHost, channelTitle, roster);
  console.log(`\nChannel: ${channelTitle}  →  host: ${hostId}`);

  // Quota saver: stop paging the uploads playlist as soon as a whole page is
  // already in the DB — since it's newest-first, every older page is ingested too.
  // Skipped under --force (re-extracts everything) and under --all: "ENTIRE
  // history" must not bail at the first already-ingested page, or scattered older
  // gaps (e.g. Shorts once dropped for sub-minute duration) are never reached. The
  // dedup gate below still keeps Gemini off videos already in the DB.
  let stoppedEarly = false;
  const videoIds = await listPlaylistVideoIds(uploadsPlaylistId, youtubeApiKey, {
    limit,
    stopAfterPage:
      options.force || options.all
        ? undefined
        : async (pageVideoIds) => {
            const known = await db
              .select({ id: streams.id })
              .from(streams)
              .where(inArray(streams.id, pageVideoIds));
            if (known.length === pageVideoIds.length) {
              stoppedEarly = true;
              return true;
            }
            return false;
          },
  });
  if (stoppedEarly) {
    console.log(
      `  (reached already-ingested history after ${videoIds.length} — stopped paging early)`,
    );
  }

  // Dedup gate: never re-pay Gemini for a stream we already have (unless --force).
  const existing =
    options.force || videoIds.length === 0
      ? new Set<string>()
      : new Set(
          (
            await db.select({ id: streams.id }).from(streams).where(inArray(streams.id, videoIds))
          ).map((r) => r.id),
        );
  const fresh = videoIds.filter((id) => !existing.has(id));
  counts.skippedExisting += videoIds.length - fresh.length;
  if (fresh.length === 0) {
    console.log(`  ${videoIds.length} found, all already ingested — nothing to do.`);
    return;
  }

  console.log(`  ${videoIds.length} found, ${fresh.length} new. Hydrating details…`);
  const { videos } = await fetchVideoDetails(fresh, youtubeApiKey);
  counts.fetched += videos.length;

  // Process one hydrated video: extract → validate → upsert, updating counters.
  // Safe to call concurrently — counter writes are atomic in single-threaded JS,
  // and each upsert runs in its own transaction on its own pooled connection.
  const processVideo = async (video: VideoDetails): Promise<void> => {
    // Once aborted, drain the in-flight pool immediately without more API calls.
    if (ctx.aborted) return;

    // Zero-duration items are live/upcoming/unparseable — not finished streams.
    if (video.durationMin <= 0 || !video.startedAt) {
      counts.skippedPreGemini += 1;
      return;
    }

    let meta: ExtractedMetadata;
    try {
      meta = await extractStreamMetadata(video, hostId, roster, {
        apiKey: geminiApiKey,
        model: options.model,
      });
    } catch (error) {
      counts.geminiFailed += 1;
      // A 429 with no server-advised delay is a hard cap (daily quota / billing).
      // Once enough pile up, stop the whole sweep instead of burning the rest.
      if (error instanceof HttpError && error.status === 429 && error.retryAfterMs === undefined) {
        counts.quotaExhausted += 1;
        // First diagnosis wins — a later `unknown` must not overwrite a specific one.
        counts.hardCapReason ??= hardCapReasonOf(error);
        if (counts.quotaExhausted >= QUOTA_ABORT_THRESHOLD && !ctx.aborted) {
          ctx.aborted = true;
          console.error(
            `\n[abort] ${counts.quotaExhausted} hard-cap Gemini 429s — ` +
              `${describeHardCap(counts.hardCapReason ?? 'unknown')}. ` +
              'Stopping; the dedup gate resumes from what is already saved.',
          );
        }
      }
      console.warn(`  ! skip ${video.id}: Gemini extraction failed — ${message(error)}`);
      return;
    }

    const parsed = streamIngestSchema.safeParse(
      buildStreamCandidate(
        video,
        hostId,
        meta,
        rosterIds,
        (id) => {
          const name = roster.get(id);
          return name ? [name] : [];
        },
        [...roster.values()],
        rosterRows,
      ),
    );
    if (!parsed.success) {
      counts.invalid += 1;
      const issues = parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ');
      console.warn(`  ! skip ${video.id}: validation failed — ${issues}`);
      return;
    }

    if (options.dryRun) {
      counts.upserted += 1;
      console.log(
        `  ✓ [dry] ${video.id} "${parsed.data.title}" — ${parsed.data.kind}, ` +
          `${parsed.data.participantIds.length} participant(s), tags: [${parsed.data.tags.join(', ')}]`,
      );
      return;
    }

    try {
      await db.transaction((tx) => upsertStreamTx(tx, parsed.data));
      counts.upserted += 1;
      console.log(`  ✓ ${video.id} "${parsed.data.title}" (${parsed.data.kind})`);
    } catch (error) {
      counts.dbFailed += 1;
      console.warn(`  ! skip ${video.id}: DB write failed — ${message(error)}`);
    }
  };

  if (options.concurrency > 1) {
    // Parallelism bounds the request rate (retry/backoff absorbs the occasional
    // 429), so the per-call `--delay` throttle is not used in this mode.
    await runPool(videos, options.concurrency, processVideo);
  } else {
    for (let i = 0; i < videos.length; i += 1) {
      if (i > 0 && options.delayMs > 0) await sleep(options.delayMs);
      await processVideo(videos[i]);
    }
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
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

  const counts: Counts = {
    fetched: 0,
    upserted: 0,
    skippedExisting: 0,
    skippedPreGemini: 0,
    geminiFailed: 0,
    invalid: 0,
    dbFailed: 0,
    quotaExhausted: 0,
    hardCapReason: null,
  };

  try {
    // The roster is our FK universe: hosts and participants must exist in it.
    const rosterRows = await db
      .select({
        id: talents.id,
        name: talents.name,
        nameJp: talents.nameJp,
        generation: talents.generation,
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
      rosterRows,
      rosterIds,
      youtubeApiKey,
      geminiApiKey,
      limit,
      options,
      counts,
      aborted: false,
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

    for (const target of targets) {
      if (ctx.aborted) break;
      try {
        await processChannel(target.channel, target.host, ctx);
      } catch (error) {
        // One bad channel (bad id, quota, transient API error) must not abort the
        // whole roster sweep — log it and carry on to the next channel.
        console.warn(`  ! channel "${target.channel}" failed — ${message(error)}`);
      }
    }
  } finally {
    await pool.end();
  }

  const wasAborted = counts.quotaExhausted >= QUOTA_ABORT_THRESHOLD;
  console.log(
    `\n${wasAborted ? `ABORTED — ${describeHardCap(counts.hardCapReason ?? 'unknown')}. ` : 'Done. '}` +
      `fetched=${counts.fetched} upserted=${counts.upserted} ` +
      `skippedExisting=${counts.skippedExisting} skippedPreGemini=${counts.skippedPreGemini} ` +
      `geminiFailed=${counts.geminiFailed} quotaExhausted=${counts.quotaExhausted} ` +
      `invalid=${counts.invalid} dbFailed=${counts.dbFailed}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Historical seed failed:', message(error));
    process.exit(1);
  });
