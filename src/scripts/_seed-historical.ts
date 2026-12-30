/**
 * The work of `seed-historical.ts` (the backfill and catch-up CLI): one channel at a
 * time, and the checks that decide its exit code. It is here so that tests can import
 * it without running the script, which reads the env and connects to the database.
 */
import { inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { streamIngestSchema } from '@/app/api/ingest/schema';
import { assertSharedOwnersKnown } from '@/data/shared-channel';
import { upsertStreamTx } from '@/db/ingest-core';
import { type schema, streams } from '@/db/schema';
import { checkAnswers } from '@/ingestion/answer-check';
import { buildStreamCandidate } from '@/ingestion/candidate';
import { type ExtractedMetadata, extractStreamMetadata } from '@/ingestion/extract';
import { clearFailure, readFailureAttempts, recordFailure } from '@/ingestion/failure-markers';
import {
  isExtractionContentFailure,
  isQuarantined,
  isQuotaExhausted,
} from '@/ingestion/quarantine';
import { describeHardCap, type HardCapReason, hardCapReasonOf } from '@/ingestion/retry';
import { type ChannelHosts, uploaderHostId } from '@/ingestion/uploader';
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
  /** New videos with too many recorded content failures (`@/ingestion/quarantine`). */
  skippedQuarantined: number;
  /** New videos that a channel outside the roster uploaded (#583). Not a failure. */
  skippedOtherChannel: number;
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
  /** Real videos only. A failed answer check isn't counted here. */
  geminiFailed: number;
  /** Answer checks that failed for any reason (#376). Each one stops the sweep. */
  answerChecksFailed: number;
  invalid: number;
  /** Streams or failure markers that couldn't be saved. */
  dbFailed: number;
  /** Hard caps from Gemini (daily quota/billing), as in `isHardCap`. */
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
    skippedQuarantined: 0,
    skippedOtherChannel: 0,
    youtubeFailed: 0,
    channelsFailed: 0,
    geminiFailed: 0,
    answerChecksFailed: 0,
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
  channelHosts: ChannelHosts;
  youtubeApiKey: string;
  geminiApiKey: string;
  /** Max recent uploads to consider per channel; `undefined` = entire history. */
  limit: number | undefined;
  options: CliOptions;
  counts: Counts;
  /**
   * Why the sweep stopped early, or `null` while it goes on: Gemini hard-capped us
   * (quota or credits), an answer check failed, or a failure marker couldn't be saved.
   */
  abortReason: string | null;
}

/** Stop the whole sweep. The first reason wins. Videos already saved stay saved. */
function abort(ctx: BackfillContext, reason: string): void {
  if (ctx.abortReason !== null) return;
  ctx.abortReason = reason;
  console.error(
    `\n[abort] ${reason}. Stopping; the dedup gate resumes from what is already saved.`,
  );
}

/** Count a hard-cap Gemini error (402, or 429), and stop the sweep once there are too many. */
function noteQuota(error: unknown, ctx: BackfillContext): void {
  if (!isQuotaExhausted(error)) return;
  const { counts } = ctx;
  counts.quotaExhausted += 1;
  // First diagnosis wins — a later `unknown` must not overwrite a specific one.
  counts.hardCapReason ??= hardCapReasonOf(error);
  if (counts.quotaExhausted >= QUOTA_ABORT_THRESHOLD) {
    abort(
      ctx,
      `${counts.quotaExhausted} hard-cap Gemini errors — ${describeHardCap(counts.hardCapReason ?? 'unknown')}`,
    );
  }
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
  if (ctx.abortReason !== null) return;

  const { uploadsPlaylistId, channelTitle } = await resolveChannel(channel, youtubeApiKey);
  const hostId = resolveHost(explicitHost, channelTitle, roster);
  // The raw channel id (UC…), to tell which videos are its own (#583). `--channel` can
  // be an @handle, so then take it from the uploads playlist id, which is the same id
  // with "UU" for "UC".
  const channelId =
    /^UC[\w-]{22}$/.test(channel) || !uploadsPlaylistId.startsWith('UU')
      ? channel
      : `UC${uploadsPlaylistId.slice(2)}`;
  // Before any Gemini call (#532).
  assertSharedOwnersKnown(hostId, rosterIds);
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

  // Quarantine gate, as in the poll endpoint (#376): skip videos whose extraction
  // keeps failing on content. Others with markers are retried only if the answer
  // check passes. If the markers can't be read, quarantined videos could be retried
  // without a limit, so the whole sweep stops, as when a marker can't be saved.
  let failureAttempts: Map<string, number>;
  try {
    failureAttempts = await readFailureAttempts(db, fresh);
  } catch (error) {
    counts.dbFailed += 1;
    abort(ctx, `could not read the failure markers of ${channel} — ${message(error)}`);
    return;
  }
  const eligible = fresh.filter((id) => !isQuarantined(failureAttempts.get(id) ?? 0));
  counts.skippedQuarantined += fresh.length - eligible.length;
  if (eligible.length === 0) {
    console.log(`  ${videoIds.length} found, ${fresh.length} new, all quarantined.`);
    return;
  }

  console.log(
    `  ${videoIds.length} found, ${fresh.length} new, ${eligible.length} not quarantined. ` +
      'Hydrating details…',
  );
  // A failed batch doesn't stop the others, so the videos we did get are still
  // handled and saved. The failed ones are counted, and fail the run (#324).
  const { videos: hydrated, failedCount } = await fetchVideoDetails(eligible, youtubeApiKey);
  counts.fetched += hydrated.length;
  counts.youtubeFailed += failedCount;
  if (failedCount > 0) {
    console.warn(`  ! videos.list failed for ${failedCount} new video(s) — they were skipped`);
  }
  // Videos without a marker go first, so they are done before a failed check can stop
  // the sweep. The sort is stable, so each group keeps its order.
  const videos = hydrated.toSorted(
    (a, b) => Number(failureAttempts.has(a.id)) - Number(failureAttempts.has(b.id)),
  );

  const geminiOptions = { apiKey: geminiApiKey, model: options.model };

  // While a marker is being saved or the answers are being checked, no worker may
  // start another Gemini extraction (#376). `hold` replaces the gate in the same
  // synchronous step that starts the write or the check, so a worker that looks at
  // the gate later always sees it.
  let gate: Promise<unknown> = Promise.resolve();
  const hold = <T>(step: Promise<T>): Promise<T> => {
    gate = Promise.allSettled([gate, step]);
    return step;
  };

  // The answer check runs at most once per channel, like once per poll request, and
  // the result is reused. Sharing the promise keeps parallel workers to one check.
  // A check never starts once the sweep has stopped.
  let answerCheck: Promise<boolean> | undefined;
  /** The check's result once it has finished, so that it can be read without an await. */
  let answersPassed: boolean | undefined;
  const answersAreUsable = (): Promise<boolean> => {
    if (answerCheck === undefined && ctx.abortReason !== null) return Promise.resolve(false);
    answerCheck ??= checkAnswers(hostId, roster, geminiOptions).then(
      () => {
        answersPassed = true;
        return true;
      },
      (error: unknown) => {
        answersPassed = false;
        counts.answerChecksFailed += 1;
        noteQuota(error, ctx);
        abort(ctx, `the Gemini answer check failed for ${hostId} — ${message(error)}`);
        return false;
      },
    );
    return answerCheck;
  };

  /** Add 1 to a video's failure count, and return whether that was saved. */
  const markFailure = async (video: VideoDetails, error: unknown): Promise<boolean> => {
    if (options.dryRun) {
      console.log(`  [dry] would add a failure marker for ${video.id}`);
      return true;
    }
    try {
      await recordFailure(db, video.id, video.channelId, message(error));
      return true;
    } catch (markError) {
      counts.dbFailed += 1;
      abort(ctx, `could not save the failure marker for ${video.id} — ${message(markError)}`);
      return false;
    }
  };

  // Process one hydrated video: extract → validate → upsert, updating counters.
  // Safe to call concurrently — counter writes are atomic in single-threaded JS,
  // and each upsert runs in its own transaction on its own pooled connection.
  const processVideo = async (video: VideoDetails): Promise<void> => {
    // Once aborted, drain the in-flight pool immediately without more API calls.
    if (ctx.abortReason !== null) return;

    // Zero-duration items are live/upcoming/unparseable — not finished streams.
    if (video.durationMin <= 0 || !video.startedAt) {
      counts.skippedPreGemini += 1;
      return;
    }

    // The uploader hosts it, whichever channel's list it was found in (#583).
    const videoHostId = uploaderHostId(video, { channelId, hostId }, ctx.channelHosts);
    if (videoHostId === null) {
      counts.skippedOtherChannel += 1;
      console.warn(`  ! skip ${video.id}: channel ${video.channelId} is not in the roster`);
      return;
    }

    // Wait until no marker write or check is in progress, since either can stop the
    // sweep. The last look at the gate, the look at the abort and the call to Gemini
    // below all run in one synchronous step after the final await, so another
    // worker's failure can't start between them. Don't move any of them into a helper
    // or add an await between them.
    for (;;) {
      const current = gate;
      await current;
      if (current !== gate) continue;
      if (ctx.abortReason !== null) return;
      // Never retry a video that failed before without a passing check (#355, #376).
      if (!failureAttempts.has(video.id) || answersPassed === true) break;
      if (answersPassed === false) return;
      // Start or join the check, then look at the gate again.
      await hold(answersAreUsable());
    }

    let meta: ExtractedMetadata;
    try {
      meta = await extractStreamMetadata(video, videoHostId, roster, geminiOptions);
    } catch (error) {
      counts.geminiFailed += 1;
      // A 402, or a 429 with no server-advised delay, is a hard cap (daily quota / billing).
      // Once enough pile up, stop the whole sweep instead of burning the rest.
      noteQuota(error, ctx);
      console.warn(`  ! skip ${video.id}: Gemini extraction failed — ${message(error)}`);
      // Only a content-level failure counts toward quarantine. Save it before the
      // check. If it can't be saved, or the check fails, the sweep stops: more tries
      // might not be limited, or could count against good videos (#355, #376).
      if (isExtractionContentFailure(error)) {
        await hold(
          (async () => {
            if (await markFailure(video, error)) await answersAreUsable();
          })(),
        );
      }
      return;
    }

    const parsed = streamIngestSchema.safeParse(
      buildStreamCandidate(
        video,
        videoHostId,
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
      return;
    }

    // The video recovered — retire its marker. Best-effort, as in the poll endpoint:
    // a leftover row is inert, since the saved stream wins the dedup gate.
    if (failureAttempts.has(video.id)) {
      try {
        await clearFailure(db, video.id);
      } catch (clearError) {
        console.warn(
          `  ! could not clear the failure marker for ${video.id} — ${message(clearError)}`,
        );
      }
    }
  };

  if (options.concurrency > 1) {
    // Parallelism bounds the request rate (retry/backoff absorbs the occasional
    // 429), so the per-call `--delay` throttle is not used in this mode.
    await runPool(videos, options.concurrency, processVideo);
  } else {
    for (let i = 0; i < videos.length; i += 1) {
      if (ctx.abortReason !== null) break;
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
    if (ctx.abortReason !== null) break;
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
  /** `MAX_GEMINI_FAILED`: videos whose extraction failed. */
  geminiFailed: number;
  /** `MAX_QUOTA_EXHAUSTED`: hard-cap Gemini errors, answer checks included. */
  quotaExhausted: number;
  /** `MAX_DB_FAILED`: streams or failure markers that couldn't be saved. */
  dbFailed: number;
}

const LIMIT_DEFAULTS: Record<keyof Limits, [envName: string, fallback: number]> = {
  youtubeFailed: ['MAX_YOUTUBE_FAILED', 1],
  geminiFailed: ['MAX_GEMINI_FAILED', 10],
  quotaExhausted: ['MAX_QUOTA_EXHAUSTED', 1],
  dbFailed: ['MAX_DB_FAILED', 1],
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
export function runFailures(counts: Counts, limits: Limits, abortReason: string | null): string[] {
  const failures: string[] = [];
  // A sweep that stopped early left videos untried, whatever the counts say.
  if (abortReason !== null) failures.push(`the sweep stopped early: ${abortReason}`);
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
  if (counts.geminiFailed >= limits.geminiFailed) {
    failures.push(
      `geminiFailed=${counts.geminiFailed} breached the threshold (${limits.geminiFailed})`,
    );
  }
  if (counts.quotaExhausted >= limits.quotaExhausted) {
    // Keep the wording in step with `describeHardCap` and the incremental ingest (#276).
    const reason = counts.hardCapReason ?? 'unknown';
    failures.push(
      `quotaExhausted=${counts.quotaExhausted} (${reason}) — ${describeHardCap(reason)}`,
    );
  }
  if (counts.dbFailed >= limits.dbFailed) {
    failures.push(`dbFailed=${counts.dbFailed} breached the threshold (${limits.dbFailed})`);
  }
  if (counts.answerChecksFailed > 0) {
    failures.push(
      `${counts.answerChecksFailed} Gemini answer check(s) failed, so the sweep stopped; ` +
        'see the log for the cause, such as a changed answer format, a quota or a network error',
    );
  }
  // Two is the smallest number that can't be just one bad video (#355).
  if (counts.geminiFailed >= 2 && counts.upserted + counts.invalid === 0) {
    failures.push(
      `no video was saved or invalid, and ${counts.geminiFailed} failed in Gemini; ` +
        'see the warnings above for the cause',
    );
  }
  return failures;
}

/** The last line of the log: every count, and whether the sweep stopped early. */
export function summaryLine(counts: Counts, abortReason: string | null): string {
  return (
    `${abortReason !== null ? `ABORTED — ${abortReason}. ` : 'Done. '}` +
    `fetched=${counts.fetched} upserted=${counts.upserted} ` +
    `skippedExisting=${counts.skippedExisting} skippedQuarantined=${counts.skippedQuarantined} ` +
    `skippedPreGemini=${counts.skippedPreGemini} ` +
    `skippedOtherChannel=${counts.skippedOtherChannel} ` +
    `youtubeFailed=${counts.youtubeFailed} channelsFailed=${counts.channelsFailed} ` +
    `geminiFailed=${counts.geminiFailed} answerChecksFailed=${counts.answerChecksFailed} ` +
    `quotaExhausted=${counts.quotaExhausted} invalid=${counts.invalid} dbFailed=${counts.dbFailed}`
  );
}
