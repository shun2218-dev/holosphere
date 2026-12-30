import 'server-only';

import { eq, inArray } from 'drizzle-orm';
import { revalidateTag } from 'next/cache';
import { assertSharedOwnersKnown } from '@/data/shared-channel';
import { db } from '@/db/client';
import { ingestStream } from '@/db/ingest';
import { streams, talents } from '@/db/schema';
import { STREAMS_TAG } from '@/db/tags';
import { checkAnswers } from '@/ingestion/answer-check';
import { isIngestAuthorized } from '@/ingestion/auth';
import { buildStreamCandidate } from '@/ingestion/candidate';
import { extractStreamMetadata } from '@/ingestion/extract';
import { clearFailure, readFailureAttempts, recordFailure } from '@/ingestion/failure-markers';
import {
  isExtractionContentFailure,
  isQuarantined,
  isQuotaExhausted,
} from '@/ingestion/quarantine';
import { type HardCapReason, hardCapReasonOf } from '@/ingestion/retry';
import { channelHostsOf, uploaderHostId } from '@/ingestion/uploader';
import { fetchChannelRssVideoIds, fetchVideoDetails, type VideoDetails } from '@/ingestion/youtube';

import { streamIngestSchema } from '../../ingest/schema';

/**
 * `POST /api/ingestion/poll` — incremental ingestion for ONE channel.
 *
 * The hybrid split: the scheduler (n8n) handles cron + per-channel fan-out, and
 * this endpoint owns the actual work — dedup, hydrate, LLM extraction, validate,
 * upsert — all version-controlled and reusing the same modules as the backfill
 * CLI. Keeping it to a single channel keeps each invocation small and well under
 * any serverless time limit.
 *
 * Body: `{ channelId: string, videoIds?: string[] }`. When `videoIds` is omitted
 * the endpoint reads the channel's RSS feed itself (latest ~15), so it works
 * whether the trigger pre-fetches the feed or just names the channel.
 *
 * Its own errors all happen BEFORE `videos.list`, and only they have the marker that
 * `failedBeforeVideosList` adds. `scripts/jobs/incremental-ingest.sh` treats any other
 * failure as a lost response, because `youtubeFailed` is unknown (#323).
 *
 * Its own errors and its summary always say what happened to the RSS feed (`feed`).
 * The script never allows an unreadable feed, or an answer without this field (#325).
 *
 * Every summary also says whether Gemini's answers were checked (`answerCheck`, #355).
 * A video's first try needs no check. One is needed before retrying a video with a
 * failure marker, and after a content failure. If it fails, the request stops.
 */

/**
 * What happened to the channel's RSS feed. `ok` means it was read and checked, even if
 * it has no videos. `not-read` means we didn't try, such as when the request lists the
 * videos. Versions from before #325 don't send it, and reported a broken feed as one
 * with no videos. Keep the values the same in `scripts/jobs/incremental-ingest.sh`.
 */
type FeedResult = 'ok' | 'unreadable' | 'not-read';

/**
 * The result of this request's answer check (`@/ingestion/answer-check`). It runs at
 * most once, and the result is reused. `not-needed` means it didn't run. Versions from
 * before #355 don't send it, and retry failed videos without a check. Keep the values
 * the same in `scripts/jobs/incremental-ingest.sh`.
 */
type AnswerCheck = 'not-needed' | 'ok' | 'failed';

/** Cap per request on the videos sent to Gemini. The answer check is extra. The rest
 * are picked up by a later poll if they're still in the feed, since the dedup gate
 * skips what landed. */
const POLL_MAX_VIDEOS = 12;

/**
 * When to stop waiting for `videos.list`, including its body, retries and the waits
 * between them, so that a hanging call is reported as `youtubeFailed` (#323). There is one
 * call for at most 12 ids, which normally takes far less. The waits between its four
 * retries add up to 8.5 seconds at most. If it fails, there is nothing to send to
 * Gemini. Reading the RSS feed first can take up to 15 seconds more (see
 * `fetchChannelRssVideoIds`). This route doesn't set `maxDuration`, so Vercel's project setting decides
 * how long the rest can take. It isn't an exact cutoff: a complete, valid response
 * that is handled just before the timer runs is still used, even if slightly late.
 */
const VIDEOS_LIST_TIMEOUT_MS = 30_000;

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * An error from before `videos.list`, so no failed video can have been missed (#323).
 * NEVER use this after that call, or for an exception that could come from after it.
 * The marker tells the ingest script that the error is from this route: a gateway can
 * send the same status, or a similar `{ error }` body. Keep both sides the same.
 */
function failedBeforeVideosList(
  status: number,
  error: string,
  feed: FeedResult = 'not-read',
): Response {
  return Response.json({ error, failedBefore: 'videos.list', feed }, { status });
}

interface PollBody {
  channelId: string;
  videoIds?: string[];
}

function parseBody(raw: unknown): PollBody | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.channelId !== 'string' || record.channelId.trim() === '') return null;
  let videoIds: string[] | undefined;
  if (record.videoIds !== undefined) {
    if (!Array.isArray(record.videoIds) || !record.videoIds.every((v) => typeof v === 'string'))
      return null;
    videoIds = record.videoIds as string[];
  }
  return { channelId: record.channelId.trim(), videoIds };
}

export async function POST(request: Request): Promise<Response> {
  if (!isIngestAuthorized(request)) {
    return failedBeforeVideosList(401, 'Unauthorized');
  }

  const youtubeApiKey = process.env.YOUTUBE_API_KEY;
  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (!youtubeApiKey || !geminiApiKey) {
    console.error('[ingestion/poll] YOUTUBE_API_KEY or GEMINI_API_KEY is not configured');
    return failedBeforeVideosList(503, 'Server is not configured for polling');
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return failedBeforeVideosList(400, 'Invalid JSON body');
  }
  const body = parseBody(raw);
  if (!body) {
    return failedBeforeVideosList(400, 'Body must be { channelId: string, videoIds?: string[] }');
  }

  // The talent that owns this channel. A video in its feed can be someone else's (#583):
  // see `uploaderHostId` below.
  const [talent] = await db
    .select({ id: talents.id })
    .from(talents)
    .where(eq(talents.youtubeChannelId, body.channelId))
    .limit(1);
  if (!talent) {
    return failedBeforeVideosList(404, `No talent is registered for channel "${body.channelId}"`);
  }
  const hostId = talent.id;

  // Roster = the FK universe used to filter participant ids.
  const rosterRows = await db
    .select({ id: talents.id, name: talents.name, youtubeChannelId: talents.youtubeChannelId })
    .from(talents);
  const roster = new Map(rosterRows.map((row) => [row.id, row.name]));
  const rosterIds = new Set(roster.keys());
  const channelHosts = channelHostsOf(rosterRows);
  // Before any API call, so that failing on every poll costs nothing (#532).
  try {
    assertSharedOwnersKnown(hostId, rosterIds);
  } catch (error) {
    console.error(`[ingestion/poll] ${message(error)}`);
    return failedBeforeVideosList(503, message(error));
  }

  // Candidate ids: those the scheduler pulled from RSS, else read the feed here.
  let candidateIds: string[];
  try {
    candidateIds = body.videoIds ?? (await fetchChannelRssVideoIds(body.channelId));
  } catch (error) {
    console.warn(
      `[ingestion/poll] could not read the feed of ${body.channelId}: ${message(error)}`,
    );
    return failedBeforeVideosList(
      502,
      `Could not read the channel feed: ${message(error)}`,
      'unreadable',
    );
  }

  // Dedup gate: never re-pay Gemini for a stream we already have.
  const existing =
    candidateIds.length === 0
      ? new Set<string>()
      : new Set(
          (
            await db
              .select({ id: streams.id })
              .from(streams)
              .where(inArray(streams.id, candidateIds))
          ).map((r) => r.id),
        );

  // Quarantine gate (R6): a video whose extraction keeps content-failing must not
  // be re-polled forever. Videos with fewer failures are still retried, but only if
  // the answer check passes (#355).
  const failureAttempts = await readFailureAttempts(db, candidateIds);

  const freshAll = candidateIds.filter((id) => !existing.has(id));
  // Videos without a marker go first, so ones with markers can't take all the slots.
  // Videos whose failures don't count never get a marker, so they still can. The sort
  // is stable, so each group keeps its order.
  const unmarkedFirst = (a: string, b: string) =>
    Number(failureAttempts.has(a)) - Number(failureAttempts.has(b));
  const eligible = freshAll
    .filter((id) => !isQuarantined(failureAttempts.get(id) ?? 0))
    .sort(unmarkedFirst);
  const fresh = eligible.slice(0, POLL_MAX_VIDEOS);

  const summary = {
    channelId: body.channelId,
    hostId,
    feed: (body.videoIds ? 'not-read' : 'ok') satisfies FeedResult,
    /**
     * How many videos the feed (or the request) had, saved ones included. 0 means an
     * empty feed, not "nothing new". The ingest script needs it, and fails if it's 0
     * for every channel (#325).
     */
    candidates: candidateIds.length,
    skippedExisting: candidateIds.length - freshAll.length,
    skippedQuarantined: freshAll.length - eligible.length,
    /** Videos left for a later poll: over the cap, or after the request stopped. */
    deferred: eligible.length - fresh.length,
    /** Videos that YouTube returned details for, even if some were then deferred. */
    processed: 0,
    ingested: 0,
    skippedNotFinished: 0,
    /**
     * Finished videos that a channel outside the roster uploaded, such as a collab in
     * this feed. They aren't saved, and it isn't a failure (#583). Every poll counts and
     * looks them up again while they are in the feed. Site versions from before #583
     * don't send it, so the ingest script must not need it.
     */
    skippedOtherChannel: 0,
    /**
     * New videos whose details we couldn't get because `videos.list` failed
     * or we stopped waiting for it (#323), or came without a channel id (#583).
     * Videos missing from a successful response aren't counted. Always present:
     * `scripts/jobs/incremental-ingest.sh` rejects a response without it.
     */
    youtubeFailed: 0,
    /** Always present, even with nothing new: the ingest script needs it (#355). */
    answerCheck: 'not-needed' as AnswerCheck,
    /** Real videos only. A failed answer check isn't counted here. */
    geminiFailed: 0,
    quotaExhausted: 0,
    /**
     * Why the hard caps (402, or 429) happened, when there were any (#276). `quotaExhausted`
     * alone cannot tell "credits ran out" (never heals) from "per-day quota spent"
     * (heals at midnight Pacific), and the scheduler's failure line has to say
     * which — see `describeHardCap`.
     */
    quotaReason: null as HardCapReason | null,
    invalid: 0,
    /** Streams or failure markers that couldn't be saved. */
    dbFailed: 0,
    ingestedIds: [] as string[],
  };

  if (fresh.length === 0) {
    return Response.json(summary);
  }

  const { videos, failedCount } = await fetchVideoDetails(fresh, youtubeApiKey, {
    timeoutMs: VIDEOS_LIST_TIMEOUT_MS,
  });
  summary.youtubeFailed = failedCount;
  summary.processed = videos.length;

  const geminiOptions = { apiKey: geminiApiKey, model: process.env.GEMINI_MODEL };

  const noteQuota = (error: unknown): void => {
    if (!isQuotaExhausted(error)) return;
    summary.quotaExhausted += 1;
    // First diagnosis wins: a later `unknown` must not overwrite a specific one.
    summary.quotaReason ??= hardCapReasonOf(error);
  };

  /** Whether the answer check passes. Only the first call sends it (#355). */
  const answersAreUsable = async (): Promise<boolean> => {
    if (summary.answerCheck === 'not-needed') {
      try {
        await checkAnswers(hostId, roster, geminiOptions);
        summary.answerCheck = 'ok';
      } catch (error) {
        summary.answerCheck = 'failed';
        noteQuota(error);
        console.error(`[ingestion/poll] the Gemini answer check failed: ${message(error)}`);
      }
    }
    return summary.answerCheck === 'ok';
  };

  /** Add 1 to a video's failure count, and return whether that was saved. */
  const markFailure = async (video: VideoDetails, error: unknown): Promise<boolean> => {
    try {
      await recordFailure(db, video.id, video.channelId, message(error));
      return true;
    } catch (markError) {
      summary.dbFailed += 1;
      console.error(
        `[ingestion/poll] could not record the failure marker for ${video.id}`,
        markError,
      );
      return false;
    }
  };

  // Zero-duration items are live/upcoming/unparseable — not finished streams.
  // `videos.list` may return videos in another order, so sort them again.
  const finished = videos.filter((video) => video.durationMin > 0 && video.startedAt);
  summary.skippedNotFinished = videos.length - finished.length;

  // Credit each video to the channel that uploaded it, before Gemini sees it: the prompt
  // names the host (#583).
  const source = { channelId: body.channelId, hostId };
  const owned = finished
    .flatMap((video) => {
      const videoHostId = uploaderHostId(video, source, channelHosts);
      if (videoHostId !== null) return [{ video, videoHostId }];
      summary.skippedOtherChannel += 1;
      console.warn(
        `[ingestion/poll] skipped ${video.id}: channel ${video.channelId} is not in the roster`,
      );
      return [];
    })
    .sort((a, b) => unmarkedFirst(a.video.id, b.video.id));

  for (const [index, { video, videoHostId }] of owned.entries()) {
    if (failureAttempts.has(video.id) && !(await answersAreUsable())) {
      // Only videos with markers are left, and this one wasn't tried either.
      summary.deferred += owned.length - index;
      break;
    }

    let meta: Awaited<ReturnType<typeof extractStreamMetadata>>;
    try {
      meta = await extractStreamMetadata(video, videoHostId, roster, geminiOptions);
    } catch (error) {
      summary.geminiFailed += 1;
      noteQuota(error);
      console.warn(`[ingestion/poll] extraction failed for ${video.id}: ${message(error)}`);
      // Only a content-level failure counts toward quarantine; transport/quota errors
      // are environmental. Save it before the check, so that it still counts if the
      // check takes too long and Vercel ends the request. If it can't be saved, or
      // the check fails, stop: more tries might not be limited, or could count
      // against good videos (#355).
      if (
        isExtractionContentFailure(error) &&
        !((await markFailure(video, error)) && (await answersAreUsable()))
      ) {
        summary.deferred += owned.length - index - 1;
        break;
      }
      continue;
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
      summary.invalid += 1;
      continue;
    }

    try {
      await ingestStream(parsed.data);
      summary.ingested += 1;
      summary.ingestedIds.push(parsed.data.id);
    } catch (error) {
      summary.dbFailed += 1;
      console.error(`[ingestion/poll] persist failed for ${video.id}`, error);
      continue;
    }

    // The video recovered (the block is non-deterministic) — retire its marker.
    // Best-effort: a leftover row is inert, since the existing-row dedup wins.
    if (failureAttempts.has(video.id)) {
      try {
        await clearFailure(db, video.id);
      } catch (clearError) {
        console.error(
          `[ingestion/poll] could not clear the failure marker for ${video.id}`,
          clearError,
        );
      }
    }
  }

  // Mark the streams cache stale so new videos show from the next visit on. `'max'`
  // (the bundled guide's recommendation, #310): that visit gets the page at once and
  // starts the refresh, instead of waiting for it.
  if (summary.ingested > 0) revalidateTag(STREAMS_TAG, 'max');

  return Response.json(summary);
}
