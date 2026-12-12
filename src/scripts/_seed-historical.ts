/**
 * The work of `seed-historical.ts` (the backfill and catch-up CLI): one channel at a
 * time, and the checks that decide its exit code. It is here so that tests can import
 * it without running the script, which reads the env and connects to the database.
 */
import { inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { streamIngestSchema } from '@/app/api/ingest/schema';
import { upsertStreamTx } from '@/db/ingest-core';
import { type schema, streams } from '@/db/schema';
import { buildStreamCandidate } from '@/ingestion/candidate';
import { type ExtractedMetadata, extractStreamMetadata } from '@/ingestion/extract';
import { describeHardCap, type HardCapReason, HttpError, hardCapReasonOf } from '@/ingestion/retry';
import {
  fetchVideoDetails,
  listPlaylistVideoIds,
  resolveChannel,
  type VideoDetails,
} from '@/ingestion/youtube';

export interface CliOptions {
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

export type Db = NodePgDatabase<typeof schema>;

export interface Counts {
  fetched: number;
  upserted: number;
  skippedExisting: number;
  skippedPreGemini: number;
  /**
   * New videos whose details we couldn't get, because their `videos.list` batch
   * failed after its retries (#324). Videos missing from a successful response, such
   * as deleted or private ones, aren't counted.
   */
  youtubeFailed: number;
  /**
   * Channels that stopped with an error before or while their videos were handled,
   * such as a failed `channels.list` or `playlistItems.list` call, or a host that
   * can't be found. Nobody knows which videos they missed (#324).
   */
  channelsFailed: number;
  geminiFailed: number;
  invalid: number;
  dbFailed: number;
  /** Gemini 429s with no `retryAfterMs` — i.e. a hard cap (daily quota/billing). */
  quotaExhausted: number;
  /** Which of the two that hard cap was, as far as the response body said (#276). */
  hardCapReason: HardCapReason | null;
}

export function newCounts(): Counts {
  return {
    fetched: 0,
    upserted: 0,
    skippedExisting: 0,
    skippedPreGemini: 0,
    youtubeFailed: 0,
    channelsFailed: 0,
    geminiFailed: 0,
    invalid: 0,
    dbFailed: 0,
    quotaExhausted: 0,
    hardCapReason: null,
  };
}

/**
 * After this many hard-cap Gemini 429s we conclude the run cannot continue (the
 * per-day quota is gone, or the credits are — see `describeHardCap`) and abort
 * the whole sweep rather than churning every remaining video through it.
 * Set high enough to ride out a transient burst of hard-cap 429s (which can show
 * up under load even with quota left) and only stop on genuine exhaustion — each
 * hard-cap 429 fails fast (non-retryable), so a higher bar costs little.
 */
export const QUOTA_ABORT_THRESHOLD = 30;

export interface BackfillContext {
  db: Db;
  roster: Map<string, string>;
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

export const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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

/**
 * Pick the host talent id. An explicit `--host` wins (and must exist in the
 * roster); otherwise we match the channel title against roster display names and
 * require an unambiguous single hit.
 */
export function resolveHost(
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

/**
 * Backfill one channel's most-recent `ctx.limit` uploads. `explicitHost`, when
 * given, is the deterministic roster id of the channel owner (always set in the
 * all-roster sweep); otherwise the host is inferred from the channel title.
 */
export async function processChannel(
  channel: string,
  explicitHost: string | undefined,
  ctx: BackfillContext,
): Promise<void> {
  const { db, roster, rosterIds, youtubeApiKey, geminiApiKey, limit, options, counts } = ctx;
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
  // A failed batch doesn't stop the others, so the videos we did get are still
  // handled and saved. The failed ones are counted, and fail the run (#324).
  const { videos, failedCount } = await fetchVideoDetails(fresh, youtubeApiKey);
  counts.fetched += videos.length;
  counts.youtubeFailed += failedCount;
  if (failedCount > 0) {
    console.warn(`  ! videos.list failed for ${failedCount} new video(s) — they were skipped`);
  }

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

/**
 * Backfill each target in order. One channel's error doesn't stop the others, but
 * it is counted in `channelsFailed`, which fails the run.
 */
export async function sweep(
  targets: Array<{ channel: string; host: string | undefined }>,
  ctx: BackfillContext,
): Promise<void> {
  for (const target of targets) {
    if (ctx.aborted) break;
    try {
      await processChannel(target.channel, target.host, ctx);
    } catch (error) {
      // One bad channel (bad id, quota, transient API error) must not abort the
      // whole roster sweep — log it, count it and carry on to the next channel.
      ctx.counts.channelsFailed += 1;
      console.warn(`  ! channel "${target.channel}" failed — ${message(error)}`);
    }
  }
}

/**
 * The run fails when a count reaches its limit. The names and defaults are the same as
 * in `scripts/jobs/incremental-ingest.sh`, so both jobs treat failures alike.
 */
export interface Limits {
  /** `MAX_YOUTUBE_FAILED`: new videos whose `videos.list` call failed. */
  youtubeFailed: number;
}

const LIMIT_DEFAULTS: Record<keyof Limits, [envName: string, fallback: number]> = {
  youtubeFailed: ['MAX_YOUTUBE_FAILED', 1],
};

/** Read the limits from the env. Throws if one isn't a whole number. */
export function readLimits(env: Record<string, string | undefined>): Limits {
  const limits = {} as Limits;
  for (const [key, [name, fallback]] of Object.entries(LIMIT_DEFAULTS)) {
    const raw = env[name];
    if (raw === undefined || raw === '') {
      limits[key as keyof Limits] = fallback;
    } else if (/^(0|[1-9][0-9]{0,8})$/.test(raw)) {
      limits[key as keyof Limits] = Number(raw);
    } else {
      throw new Error(`${name} must be a whole number`);
    }
  }
  return limits;
}

/** Why the run failed, one line each. An empty list means it succeeded. */
export function runFailures(counts: Counts, limits: Limits): string[] {
  const failures: string[] = [];
  if (counts.youtubeFailed >= limits.youtubeFailed) {
    failures.push(
      `youtubeFailed=${counts.youtubeFailed} breached the threshold (${limits.youtubeFailed}) — ` +
        'videos.list failed for that many new videos; see the warnings above for the cause, ' +
        'such as the YouTube daily quota or the API key',
    );
  }
  if (counts.channelsFailed > 0) {
    failures.push(
      `${counts.channelsFailed} channel(s) failed, so their missing videos are unknown; ` +
        'see the warnings above',
    );
  }
  return failures;
}

/** The last line of the log: every count, and whether the sweep stopped early. */
export function summaryLine(counts: Counts): string {
  const wasAborted = counts.quotaExhausted >= QUOTA_ABORT_THRESHOLD;
  return (
    `${wasAborted ? `ABORTED — ${describeHardCap(counts.hardCapReason ?? 'unknown')}. ` : 'Done. '}` +
    `fetched=${counts.fetched} upserted=${counts.upserted} ` +
    `skippedExisting=${counts.skippedExisting} skippedPreGemini=${counts.skippedPreGemini} ` +
    `youtubeFailed=${counts.youtubeFailed} channelsFailed=${counts.channelsFailed} ` +
    `geminiFailed=${counts.geminiFailed} quotaExhausted=${counts.quotaExhausted} ` +
    `invalid=${counts.invalid} dbFailed=${counts.dbFailed}`
  );
}
