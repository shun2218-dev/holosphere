/**
 * YouTube data access shared by both ingestion paths — the historical backfill
 * CLI and the incremental poll endpoint. Deterministic stream fields (id, title,
 * start time, duration) come from here; the fuzzy bits come from `./extract`.
 *
 * Free of `server-only`/`@/db/client` so it runs in the Next.js server graph and
 * in standalone Node scripts (tsx) alike.
 */
import { HttpError, isRetryableError, untilAborted, withRetry } from './retry';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
/** YouTube caps `id`/`maxResults` batch endpoints at 50 items per call. */
const YT_PAGE_SIZE = 50;

/** A YouTube video reduced to the fields this pipeline cares about. */
export interface VideoDetails {
  id: string;
  title: string;
  description: string;
  /** The channel that uploaded it, which can differ from the feed it was found in (#583). */
  channelId: string;
  channelTitle: string;
  /** Real stream start (live details) when available, else the upload time. */
  startedAt: string;
  durationMin: number;
}

interface ChannelsListResponse {
  items?: Array<{
    snippet?: { title?: string };
    contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }>;
}

interface PlaylistItemsResponse {
  nextPageToken?: string;
  items?: Array<{ contentDetails?: { videoId?: string } }>;
}

interface VideosListResponse {
  items?: Array<{
    id?: string;
    snippet?: {
      title?: string;
      description?: string;
      publishedAt?: string;
      channelId?: string;
      channelTitle?: string;
    };
    contentDetails?: { duration?: string };
    liveStreamingDetails?: { actualStartTime?: string };
  }>;
}

const errMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Strip the API key of `url` from it, or from a response body, before it reaches a log line. */
function redactKey(text: string, url: string): string {
  const key = new URL(url).searchParams.get('key');
  return (key ? text.replaceAll(key, '***') : text).replace(
    /((?:^|[^a-z])key=)[^&\s"'<>]+/gi,
    '$1***',
  );
}

/**
 * Error reasons that mean the project's YouTube quota is spent. It only comes back
 * when the quota resets (midnight Pacific), so retrying just sends doomed requests.
 */
const QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded', 'dailyLimitExceededUnreg']);
/** Error reasons for a short-term rate limit, which clears after a short wait. */
const RATE_LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

/**
 * The longest server-advised wait we accept (#326). A longer `Retry-After` fails
 * straight away: `withRetry` would cut it to its own 30-second longest wait and
 * retry too early, and it is as long as the poll's whole time limit for
 * `videos.list` (#323).
 */
export const YOUTUBE_MAX_RETRY_AFTER_MS = 30_000;

/**
 * The kind of limit a 403 or 429 reports: the spent daily quota, or a short-term
 * rate limit.
 */
export type YouTubeLimit = 'daily-quota' | 'rate-limit';

/**
 * An error from a YouTube Data API call. Callers decide by `limit`, which was read
 * from the whole response body, never by searching `message`: that only has the
 * start of the body (#326).
 */
export class YouTubeApiError extends HttpError {
  constructor(
    status: number,
    message: string,
    /** Whether `fetchJson` may send the request again. */
    readonly retryable: boolean,
    /** Set for a 403 or 429 that is a quota or rate limit. */
    readonly limit?: YouTubeLimit,
    retryAfterMs?: number,
  ) {
    super(status, message, retryAfterMs);
    this.name = 'YouTubeApiError';
  }
}

/**
 * The quota or rate limit that an error from the YouTube client reports, or `null`
 * when it is another error. Either kind means "stop sending requests for now": a
 * rate limit only surfaces after its retries, or when it asked for a long wait.
 */
export function youtubeLimitOf(error: unknown): YouTubeLimit | null {
  return error instanceof YouTubeApiError ? (error.limit ?? null) : null;
}

/**
 * The `reason` values in a Google API error body:
 * `{"error": {"errors": [{"reason": "quotaExceeded"}], "details": [{"reason": …}]}}`,
 * plus every known reason that appears as a word anywhere in the body, such as
 * `{"error": {"message": "quotaExceeded"}}` or a body that isn't JSON. Any sign of a
 * spent quota then counts, even next to a rate-limit reason.
 */
export function youtubeErrorReasons(body: string): string[] {
  const reasons: string[] = [];
  try {
    const error = (JSON.parse(body) as { error?: unknown } | null)?.error;
    if (error && typeof error === 'object') {
      const { errors, details } = error as { errors?: unknown; details?: unknown };
      for (const entry of [errors, details].flatMap((list) => (Array.isArray(list) ? list : []))) {
        const reason = (entry as { reason?: unknown } | null)?.reason;
        if (typeof reason === 'string') reasons.push(reason);
      }
    }
  } catch {
    // Not JSON: only the word search below.
  }
  for (const known of [...QUOTA_REASONS, ...RATE_LIMIT_REASONS]) {
    if (!reasons.includes(known) && new RegExp(`\\b${known}\\b`).test(body)) reasons.push(known);
  }
  return reasons;
}

/**
 * Read a `Retry-After` header: a whole number of seconds or an HTTP date (RFC 9110
 * §10.2.3). Returns milliseconds, or `undefined` when it is missing or unreadable.
 * A date in the past means "now" (0).
 */
export function parseRetryAfter(
  value: string | null | undefined,
  now = Date.now(),
): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  // A date names its day and month. Without this, `Date.parse` reads "-5" or "1.5"
  // as a date.
  if (!/[A-Za-z]/.test(text)) return undefined;
  const at = Date.parse(text);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, at - now);
}

/**
 * Decide what a failed API response means (#326):
 *
 * - A **quota** reason (`quotaExceeded`, `dailyLimitExceeded…`) on a 403 or 429:
 *   the daily quota is gone. Fail straight away; it can't recover today.
 * - A **rate-limit** reason (`rateLimitExceeded`, `userRateLimitExceeded`) on a 403
 *   or 429, or a 429 without a quota reason: a short-term limit. Retry, waiting for
 *   `Retry-After` when it is there, else `withRetry`'s growing waits. A
 *   `Retry-After` over {@link YOUTUBE_MAX_RETRY_AFTER_MS} fails straight away.
 * - Any other 403 (a bad key, a disabled API), and other 4xx: permanent for this
 *   request. Fail straight away.
 * - 5xx: retry with `withRetry`'s growing waits.
 *
 * A quota reason wins over a rate-limit reason in the same body, so a doubtful
 * response never makes us send more requests.
 */
export function classifyYouTubeError(
  status: number,
  body: string,
  retryAfterHeader: string | null | undefined,
  now = Date.now(),
): { retryable: boolean; limit?: YouTubeLimit; retryAfterMs?: number } {
  if (status !== 403 && status !== 429) return { retryable: status >= 500 };

  const reasons = youtubeErrorReasons(body);
  if (reasons.some((reason) => QUOTA_REASONS.has(reason))) {
    return { retryable: false, limit: 'daily-quota' };
  }
  const rateLimited = status === 429 || reasons.some((reason) => RATE_LIMIT_REASONS.has(reason));
  if (!rateLimited) return { retryable: false };

  const retryAfterMs = parseRetryAfter(retryAfterHeader, now);
  const retryable = retryAfterMs === undefined || retryAfterMs <= YOUTUBE_MAX_RETRY_AFTER_MS;
  return { retryable, limit: 'rate-limit', retryAfterMs };
}

async function fetchJsonOnce<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const { retryable, limit, retryAfterMs } = classifyYouTubeError(
      res.status,
      body,
      // Optional so a response without headers (a test double) still works.
      res.headers?.get('retry-after'),
    );
    throw new YouTubeApiError(
      res.status,
      `HTTP ${res.status} ${res.statusText} — ${redactKey(url, url)} — ${redactKey(body, url).slice(0, 300)}`,
      retryable,
      limit,
      retryAfterMs,
    );
  }
  return (await res.json()) as T;
}

/** Thrown instead of sending a request once a {@link YouTubeCallBudget} is spent. */
export class YouTubeCallBudgetExceededError extends Error {
  constructor(readonly limit: number) {
    super(`The YouTube request limit (${limit}) is reached`);
    this.name = 'YouTubeCallBudgetExceededError';
  }
}

/**
 * A cap on requests that cost 1 quota unit each, retries included (#336). The same idea
 * as `GeminiCallBudget`: a request takes its place before it is sent.
 */
export class YouTubeCallBudget {
  #used = 0;

  constructor(readonly limit: number) {
    if (!Number.isInteger(limit) || limit < 0) {
      throw new RangeError(`A YouTube request limit must be a whole number ≥ 0, not ${limit}`);
    }
  }

  /** Requests sent so far. */
  get used(): number {
    return this.#used;
  }

  /** Count one request, or throw if the limit is already reached. */
  take(): void {
    if (this.#used >= this.limit) throw new YouTubeCallBudgetExceededError(this.limit);
    this.#used += 1;
  }
}

/** `withRetry`'s test for the API calls: a YouTube error has already decided. */
function isRetryableYouTubeError(error: unknown): boolean {
  if (error instanceof YouTubeCallBudgetExceededError) return false; // stays spent
  if (error instanceof YouTubeApiError) return error.retryable;
  return isRetryableError(error); // network and parsing errors
}

/**
 * GET/POST a JSON endpoint. Retries 5xx, network and parsing errors with growing
 * waits, and short-term rate limits (429, or 403 `rateLimitExceeded`) after their
 * `Retry-After` (#326). A spent daily quota (403 or 429 `quotaExceeded`), a
 * `Retry-After` over 30 seconds and other 4xx are not retried: they surface
 * immediately so the caller can skip or stop rather than spin. See
 * {@link classifyYouTubeError}.
 *
 * There is no time limit unless `signal` sets one. It covers the request, the body,
 * every retry and the waits between them. `stopRetrying` is for calls that share a
 * quota: see {@link YouTubeCallOptions}.
 */
async function fetchJson<T>(
  url: string,
  { signal, stopRetrying, budget }: { signal?: AbortSignal } & YouTubeCallOptions = {},
  label = 'youtube',
): Promise<T> {
  return withRetry(
    async () => {
      budget?.take();
      return fetchJsonOnce<T>(url, signal && { signal });
    },
    { label, signal, stopRetrying, isRetryable: isRetryableYouTubeError },
  );
}

export interface YouTubeCallOptions {
  /**
   * When this aborts, no more retries are sent, and a wait for one ends at once (the
   * last error is thrown). A request already sent still finishes, so a response
   * already paid for isn't lost. Calls running side by side share one, so that when
   * one finds the quota spent the others stop too (#326).
   */
  stopRetrying?: AbortSignal;
  /** Counts every request, retries included, and stops at its limit. */
  budget?: YouTubeCallBudget;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Convert an ISO-8601 duration (e.g. "PT1H30M5S") to whole minutes. Returns 0
 * for an unparseable or zero-length value — the caller treats that as "not a
 * finished stream" and skips it.
 */
export function isoDurationToMinutes(iso: string | undefined): number {
  if (!iso) return 0;
  const match = iso.match(
    /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/,
  );
  if (!match) return 0;
  const [, weeks, days, hours, minutes, seconds] = match;
  const total =
    Number(weeks ?? 0) * 7 * 24 * 60 +
    Number(days ?? 0) * 24 * 60 +
    Number(hours ?? 0) * 60 +
    Number(minutes ?? 0) +
    Number(seconds ?? 0) / 60;
  // Floor any non-zero duration to 1 minute so sub-30s Shorts aren't rounded to
  // 0 and dropped; a genuine zero (live/upcoming/premiere placeholder, "P0D",
  // unparseable) stays 0 so the downstream "not a finished stream" guards skip it.
  return total > 0 ? Math.max(1, Math.round(total)) : 0;
}

function youtubeUrl(path: string, params: Record<string, string>, apiKey: string): string {
  const url = new URL(`${YOUTUBE_API_BASE}/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('key', apiKey);
  return url.toString();
}

/** Resolve a channel id (UC…) or @handle to its "uploads" playlist + title. */
export async function resolveChannel(
  channel: string,
  apiKey: string,
): Promise<{ uploadsPlaylistId: string; channelTitle: string }> {
  const selector: Record<string, string> = channel.startsWith('@')
    ? { forHandle: channel }
    : { id: channel };
  const data = await fetchJson<ChannelsListResponse>(
    youtubeUrl('channels', { part: 'snippet,contentDetails', ...selector }, apiKey),
  );
  const item = data.items?.[0];
  const uploadsPlaylistId = item?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    throw new Error(`Could not resolve an uploads playlist for channel "${channel}"`);
  }
  return { uploadsPlaylistId, channelTitle: item?.snippet?.title ?? channel };
}

export interface ListVideoIdsOptions {
  /** Stop after collecting this many ids (newest-first). */
  limit?: number;
  /**
   * Quota saver. Called with each fetched page's video ids (newest-first); return
   * `true` to STOP paging. The uploads playlist is newest-first, so once a whole
   * page is already in the DB, every OLDER page is too — fetching them would just
   * burn YouTube quota. Used on resume to skip a channel's already-ingested tail.
   */
  stopAfterPage?: (pageVideoIds: string[]) => Promise<boolean> | boolean;
}

/** Page through a playlist, returning video ids newest-first (up to `limit`). */
export async function listPlaylistVideoIds(
  playlistId: string,
  apiKey: string,
  options: ListVideoIdsOptions = {},
): Promise<string[]> {
  const { limit, stopAfterPage } = options;
  const ids: string[] = [];
  let pageToken: string | undefined;

  do {
    const params: Record<string, string> = {
      part: 'contentDetails',
      playlistId,
      maxResults: String(YT_PAGE_SIZE),
    };
    if (pageToken) params.pageToken = pageToken;

    const page = await fetchJson<PlaylistItemsResponse>(
      youtubeUrl('playlistItems', params, apiKey),
    );
    const pageVideoIds: string[] = [];
    for (const entry of page.items ?? []) {
      const videoId = entry.contentDetails?.videoId;
      if (!videoId) continue;
      pageVideoIds.push(videoId);
      ids.push(videoId);
      if (limit !== undefined && ids.length >= limit) return ids.slice(0, limit);
    }

    // Whole page already ingested → everything older is too: stop, don't page on.
    if (stopAfterPage && pageVideoIds.length > 0 && (await stopAfterPage(pageVideoIds))) break;

    pageToken = page.nextPageToken;
  } while (pageToken);

  return ids;
}

export interface VideoDetailsResult {
  videos: VideoDetails[];
  /**
   * How many requested ids were in batches whose `videos.list` call failed, or that
   * we stopped waiting for, after any retries. Also videos returned without a channel id
   * (#583). An id that is only missing from a successful response (deleted or private,
   * for example) isn't a failure.
   */
  failedCount: number;
}

export interface FetchVideoDetailsOptions {
  /**
   * When to stop waiting for the whole call: every batch, response body, retry and
   * wait between retries. The batch in progress and those not sent yet then count as
   * failed. It isn't an exact cutoff: the timer can run late, and a complete response
   * handled before it runs is used. The default is to wait for as long as it takes.
   */
  timeoutMs?: number;
}

/**
 * Hydrate video ids (in batches of 50) into `VideoDetails`. A failed batch doesn't
 * stop the others. Its ids are added to `failedCount`, so callers can tell a failed
 * call from videos that no longer exist (#323).
 */
export async function fetchVideoDetails(
  videoIds: string[],
  apiKey: string,
  { timeoutMs }: FetchVideoDetailsOptions = {},
): Promise<VideoDetailsResult> {
  if (timeoutMs === undefined) return fetchVideoBatches(videoIds, apiKey);

  return withTimeLimit(timeoutMs, (signal) => fetchVideoBatches(videoIds, apiKey, signal));
}

/** Run `work` with a signal that aborts after `ms`, and clear the timer at the end. */
async function withTimeLimit<T>(ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`gave up after ${ms}ms`)), ms);
  try {
    return await work(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** One `videos.list` call for up to 50 ids: 1 quota unit. Throws when the call fails. */
function requestVideoPage(
  batch: string[],
  apiKey: string,
  options: { signal?: AbortSignal } & YouTubeCallOptions,
): Promise<VideosListResponse> {
  return fetchJson<VideosListResponse>(
    youtubeUrl(
      'videos',
      {
        part: 'snippet,contentDetails,liveStreamingDetails',
        id: batch.join(','),
      },
      apiKey,
    ),
    options,
  );
}

/** The usable videos of one page, and how many came without a channel id. */
function readVideoPage(page: VideosListResponse): VideoDetailsResult {
  const videos: VideoDetails[] = [];
  let failedCount = 0;
  for (const item of page.items ?? []) {
    const id = item.id;
    const title = item.snippet?.title?.trim();
    if (!id || !title) continue;
    // YouTube always sends this. Without it nobody knows whose video it is, and a wrong
    // host would stay: a saved video is never fetched again. So don't guess. Counting
    // it as failed makes the job fail visibly, and the next run asks again (#583).
    const channelId = item.snippet?.channelId;
    if (!channelId) {
      failedCount += 1;
      console.warn(`videos.list returned ${id} without a channel id — skipping it`);
      continue;
    }
    videos.push({
      id,
      title,
      description: item.snippet?.description ?? '',
      channelId,
      channelTitle: item.snippet?.channelTitle ?? '',
      startedAt: item.liveStreamingDetails?.actualStartTime ?? item.snippet?.publishedAt ?? '',
      durationMin: isoDurationToMinutes(item.contentDetails?.duration),
    });
  }
  return { videos, failedCount };
}

async function fetchVideoBatches(
  videoIds: string[],
  apiKey: string,
  signal?: AbortSignal,
): Promise<VideoDetailsResult> {
  const videos: VideoDetails[] = [];
  let failedCount = 0;

  for (const batch of chunk(videoIds, YT_PAGE_SIZE)) {
    let page: VideosListResponse;
    try {
      page = await requestVideoPage(batch, apiKey, { signal });
    } catch (error) {
      failedCount += batch.length;
      console.warn(
        `videos.list failed for a batch of ${batch.length} — skipping it: ${errMessage(error)}`,
      );
      continue;
    }
    // Outside the `try`: a page we can't read isn't a failed call, so it throws.
    const result = readVideoPage(page);
    videos.push(...result.videos);
    failedCount += result.failedCount;
  }

  return { videos, failedCount };
}

/**
 * The details of up to 50 videos: one `videos.list` call, 1 quota unit. Unlike
 * `fetchVideoDetails`, it throws when the call fails, so the caller can stop on a spent
 * quota or `budget`. Videos that YouTube doesn't return are missing from the result.
 */
export async function fetchVideoDetailsBatch(
  videoIds: string[],
  apiKey: string,
  options: YouTubeCallOptions = {},
): Promise<VideoDetails[]> {
  if (videoIds.length === 0) return [];
  if (videoIds.length > YT_PAGE_SIZE) {
    throw new Error(
      `fetchVideoDetailsBatch: ${videoIds.length} ids exceeds the ${YT_PAGE_SIZE}-id batch limit — chunk before calling`,
    );
  }
  return readVideoPage(await requestVideoPage(videoIds, apiKey, options)).videos;
}

/**
 * Which channel uploaded each video, for up to 50 ids: one `videos.list` call, 1 quota
 * unit. Like `fetchVideoStats`, it throws when the call fails, so the caller can stop on
 * a spent quota. Videos that YouTube doesn't return are missing from the result.
 */
export async function fetchVideoUploaders(
  videoIds: string[],
  apiKey: string,
): Promise<Map<string, { channelId: string; channelTitle: string }>> {
  if (videoIds.length === 0) return new Map();
  if (videoIds.length > YT_PAGE_SIZE) {
    throw new Error(
      `fetchVideoUploaders: ${videoIds.length} ids exceeds the ${YT_PAGE_SIZE}-id batch limit — chunk before calling`,
    );
  }
  const page = await fetchJson<VideosListResponse>(
    youtubeUrl('videos', { part: 'snippet', id: videoIds.join(',') }, apiKey),
  );
  const uploaders = new Map<string, { channelId: string; channelTitle: string }>();
  for (const { id, snippet } of page.items ?? []) {
    if (!id || !snippet?.channelId) continue;
    uploaders.set(id, { channelId: snippet.channelId, channelTitle: snippet.channelTitle ?? '' });
  }
  return uploaders;
}

/** A video's public engagement counts. Hideable counts are `null` when absent. */
export interface VideoStats {
  id: string;
  /** `viewCount` — effectively always present, but treated as nullable to be safe. */
  viewCount: number | null;
  /** `likeCount` — `null` when the uploader hides likes (then absent from the API). */
  likeCount: number | null;
  /** `commentCount` — `null` when comments are disabled (then absent from the API). */
  commentCount: number | null;
}

interface VideosStatsResponse {
  items?: Array<{
    id?: string;
    statistics?: {
      viewCount?: string;
      likeCount?: string;
      commentCount?: string;
    };
  }>;
}

/**
 * Parse a YouTube `statistics` count (a numeric *string*) to a number, or `null`
 * when the field is absent (hidden likes / disabled comments) or unparseable.
 * Never returns 0 for a missing value — `0` is a real count and would lie.
 *
 * View counts stay well under `Number.MAX_SAFE_INTEGER` (2⁵³), so `number` keeps
 * full precision here; the DB column is `bigint` for the same headroom reason.
 */
function parseCount(value: string | undefined): number | null {
  if (value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Fetch public statistics (views / likes / comments) for up to 50 video ids in a
 * single `videos.list?part=statistics` call — **1 quota unit**, the cheapest YouTube
 * endpoint. Used by the metrics sweep (`src/scripts/refresh-metrics.ts`).
 *
 * Chunking to ≤50 ids is the *caller's* job (it owns per-batch quota/threshold
 * accounting and the quota-exhaustion abort); this helper validates the bound and
 * fetches exactly one batch. Unlike `fetchVideoDetails`, which counts a failed
 * batch and moves on, this **throws** on a failed call (via the shared `withRetry`
 * in `fetchJson`, which fails fast on a spent quota) so the sweep can categorise the
 * error — hard-quota vs. transient HTTP — and decide whether to stop.
 *
 * Reconcile **by id**: an id that no longer exists is simply omitted from `items`
 * (never positionally aligned), so the result may be shorter than the input.
 */
export async function fetchVideoStats(
  videoIds: string[],
  apiKey: string,
  options: YouTubeCallOptions = {},
): Promise<VideoStats[]> {
  if (videoIds.length === 0) return [];
  if (videoIds.length > YT_PAGE_SIZE) {
    throw new Error(
      `fetchVideoStats: ${videoIds.length} ids exceeds the ${YT_PAGE_SIZE}-id batch limit — chunk before calling`,
    );
  }

  const page = await fetchJson<VideosStatsResponse>(
    youtubeUrl(
      'videos',
      { part: 'statistics', id: videoIds.join(','), maxResults: String(YT_PAGE_SIZE) },
      apiKey,
    ),
    options,
  );

  const stats: VideoStats[] = [];
  for (const item of page.items ?? []) {
    if (!item.id) continue;
    stats.push({
      id: item.id,
      viewCount: parseCount(item.statistics?.viewCount),
      likeCount: parseCount(item.statistics?.likeCount),
      commentCount: parseCount(item.statistics?.commentCount),
    });
  }
  return stats;
}

/** A channel's public lifetime statistics. A hidden subscriber count is `null`. */
export interface ChannelStats {
  id: string;
  /** Lifetime channel `viewCount` — effectively always present, nullable to be safe. */
  viewCount: number | null;
  /** `subscriberCount` — `null` when the channel hides it (`hiddenSubscriberCount`). */
  subscriberCount: number | null;
  /** Public upload `videoCount` — effectively always present, nullable to be safe. */
  videoCount: number | null;
}

interface ChannelsStatsResponse {
  items?: Array<{
    id?: string;
    statistics?: {
      viewCount?: string;
      subscriberCount?: string;
      hiddenSubscriberCount?: boolean;
      videoCount?: string;
    };
  }>;
}

/**
 * Fetch public statistics (lifetime views / subscribers / uploads) for up to 50
 * channel ids in a single `channels.list?part=statistics` call — **1 quota unit**,
 * the cheapest YouTube endpoint, never `search.list`. Used by the channel sweep in
 * `src/scripts/refresh-metrics.ts` to feed channel-level milestones (epic #122).
 *
 * Mirrors `fetchVideoStats`: chunking to ≤50 ids is the *caller's* job (it owns the
 * per-batch quota/threshold accounting and the quota-exhaustion abort); this helper
 * validates the bound and fetches exactly one batch, and **throws** on a failed call
 * (via the shared `withRetry`, which fails fast on a spent quota) so the sweep can
 * categorise hard-quota vs. transient HTTP and decide whether to stop.
 *
 * Reconcile **by id**: a channel id that no longer resolves is simply omitted from
 * `items` (never positionally aligned), so the result may be shorter than the input.
 *
 * Subscriber honesty: when a channel hides its subscriber count the API sets
 * `hiddenSubscriberCount: true` and reports `subscriberCount: "0"` — a `0` that lies.
 * That case is normalised to `null`, never `0` (the same rule as hidden video likes).
 */
export async function fetchChannelStats(
  channelIds: string[],
  apiKey: string,
  options: YouTubeCallOptions = {},
): Promise<ChannelStats[]> {
  if (channelIds.length === 0) return [];
  if (channelIds.length > YT_PAGE_SIZE) {
    throw new Error(
      `fetchChannelStats: ${channelIds.length} ids exceeds the ${YT_PAGE_SIZE}-id batch limit — chunk before calling`,
    );
  }

  const page = await fetchJson<ChannelsStatsResponse>(
    youtubeUrl(
      'channels',
      { part: 'statistics', id: channelIds.join(','), maxResults: String(YT_PAGE_SIZE) },
      apiKey,
    ),
    options,
  );

  const stats: ChannelStats[] = [];
  for (const item of page.items ?? []) {
    if (!item.id) continue;
    const s = item.statistics;
    stats.push({
      id: item.id,
      viewCount: parseCount(s?.viewCount),
      // Hidden subscriber count → null, not the API's lying "0".
      subscriberCount: s?.hiddenSubscriberCount ? null : parseCount(s?.subscriberCount),
      videoCount: parseCount(s?.videoCount),
    });
  }
  return stats;
}

/** Build a channel's public RSS feed URL (latest ~15 uploads, no API key/quota). */
export function channelRssUrl(channelId: string): string {
  return `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
}

/** The only XML declaration we accept. A feed without one means the same. */
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

/** The root's only attributes, exactly as in real feeds. They give each name its meaning. */
const FEED_NAMESPACES = new Map([
  ['xmlns', 'http://www.w3.org/2005/Atom'],
  ['xmlns:yt', 'http://www.youtube.com/xml/schemas/2015'],
  ['xmlns:media', 'http://search.yahoo.com/mrss/'],
]);

/**
 * One tag without its `<`, and the text up to the next one. Values can't contain `<`.
 * `\s` would also match characters that aren't spaces in XML, such as U+00A0.
 */
const XML_TAG =
  /^(\/?)([\w.:-]+)((?:[ \t\r\n]+[\w.:-]+[ \t\r\n]*=[ \t\r\n]*(?:"[^"]*"|'[^']*'))*)[ \t\r\n]*(\/?)>([\s\S]*)$/;
const XML_ATTRIBUTE = /([\w.:-]+)[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|'([^']*)')/g;
/** An element or attribute name: ASCII only, with a prefix that the root declares or none. */
const XML_NAME = /^(?:(?:yt|media):)?[A-Za-z_][\w.-]*$/;
const XML_BLANK = /^[ \t\r\n]*$/;
const NOT_XML_CHARACTER = /[^\t\n\r -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
/** A reference, or an `&` that doesn't start a valid one. */
const XML_REFERENCE = /&(?:(?:amp|lt|gt|quot|apos);|#(\d+);|#x([\dA-Fa-f]+);)?/g;

/** Real feeds have 5 levels. The limit keeps the paths short, so reading stays linear. */
const XML_MAX_DEPTH = 10;

interface XmlElement {
  /** Such as `feed/entry/yt:videoId`. */
  path: string;
  /** Its name without a prefix. */
  localName: string;
  /** Not unescaped or trimmed. */
  attributes: Map<string, string>;
  /** Not unescaped or trimmed, but empty if it's only spaces or there are child elements. */
  text: string;
}

const invalidXml = () => new Error('the feed is cut off, or has XML that we do not recognise');

/** Throw if there's a character, or a reference to one, that XML 1.0 doesn't allow. */
function checkXmlCharacters(xml: string): void {
  if (NOT_XML_CHARACTER.test(xml)) throw invalidXml();
  for (const [reference, decimal, hex] of xml.matchAll(XML_REFERENCE)) {
    if (reference === '&') throw invalidXml();
    if (decimal === undefined && hex === undefined) continue;
    const code = decimal === undefined ? Number.parseInt(hex, 16) : Number(decimal);
    if (code > 0x10ffff || NOT_XML_CHARACTER.test(String.fromCodePoint(code))) throw invalidXml();
  }
}

/** Read a tag's attributes. Only the root can declare namespaces, and it has nothing else. */
function readAttributes(source: string, isRoot: boolean): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [, name, double, single] of source.matchAll(XML_ATTRIBUTE)) {
    const value = double ?? single;
    const allowed = isRoot
      ? FEED_NAMESPACES.get(name) === value
      : name !== 'xmlns' && XML_NAME.test(name);
    if (!allowed || attributes.has(name)) throw invalidXml();
    attributes.set(name, value);
  }
  if (isRoot && attributes.size !== FEED_NAMESPACES.size) throw invalidXml();
  return attributes;
}

/**
 * Yield each element when it ends, so children come before their parent. This isn't a
 * general XML reader. It throws on anything that isn't well-formed, and on XML that
 * real feeds don't use: other namespaces or prefixes (even `xml:`), names that aren't
 * ASCII, text next to child elements, processing instructions, and anything that
 * starts with `<!` (comments, CDATA and DOCTYPEs). Names then always mean the same
 * thing. Each step reads its part of the text once, so the time is linear.
 *
 * `xml` is already decoded. `fetch` replaces invalid UTF-8 with U+FFFD, which XML allows.
 */
function* readXml(xml: string): Generator<XmlElement> {
  checkXmlCharacters(xml);
  const body = xml.startsWith(XML_DECLARATION) ? xml.slice(XML_DECLARATION.length) : xml;
  const [start, ...pieces] = body.split('<');
  if (!XML_BLANK.test(start)) throw invalidXml();

  const open: (XmlElement & { name: string })[] = [];
  for (const [i, piece] of pieces.entries()) {
    const match = XML_TAG.exec(piece);
    if (!match) throw invalidXml();
    const [, closing, name, attributeSource, selfClosing, rawText] = match;
    if (rawText.includes(']]>')) throw invalidXml();
    const text = XML_BLANK.test(rawText) ? '' : rawText;
    const parent = open.at(-1);

    if (closing) {
      if (parent?.name !== name || attributeSource || selfClosing || text) throw invalidXml();
      open.pop();
      yield parent;
      continue;
    }
    // Only the first tag can have no parent: the root.
    if (parent ? parent.text || open.length >= XML_MAX_DEPTH : i > 0) throw invalidXml();
    if (!XML_NAME.test(name)) throw invalidXml();
    const path = parent ? `${parent.path}/${name}` : name;
    const localName = name.slice(name.indexOf(':') + 1);
    const attributes = readAttributes(attributeSource, !parent);
    const element = { path, name, localName, attributes, text };
    if (!selfClosing) open.push(element);
    else if (text) throw invalidXml();
    else yield element;
  }
  if (open.length > 0 || pieces.length === 0) throw invalidXml();
}

/** The elements outside entries that we know. A new one could be a renamed entry. */
const FEED_HEADER_PATHS = new Set([
  'feed',
  'feed/link',
  'feed/id',
  'feed/yt:channelId',
  'feed/title',
  'feed/author',
  'feed/author/name',
  'feed/author/uri',
  'feed/published',
  'feed/updated',
]);

const CHANNEL_URL_PREFIX = /^https?:\/\/www\.youtube\.com\/channel\//;

/** The rest of `value` after `prefix`. An empty value stays empty. */
function afterPrefix(value: string, prefix: RegExp): string {
  if (value && !prefix.test(value)) throw new Error('the feed has an id we do not recognise');
  return value.replace(prefix, '');
}

/**
 * Check that `xml` is this channel's whole feed, and return its video ids, newest
 * first and without repeats. A feed with no entries is fine.
 *
 * YouTube doesn't document this feed, so this requires what real feeds read in
 * November 2026 have in common: the namespaces, the header fields, and how ids and
 * links are written. That keeps missing videos from passing as "no new videos" (#325).
 * Error pages, cut-off responses, other channels' feeds and many format changes throw.
 * Some valid feeds do too, but that fails visibly. Entries can have other fields, so
 * it can't notice videos that only appear there in a form we don't know.
 *
 * Ids and link URLs are compared exactly, without unescaping or trimming. Public
 * parsers have seen channel ids that are empty or have no `UC`, so those are fine.
 */
export function parseChannelFeed(xml: string, channelId: string): string[] {
  const videoIds: string[] = [];
  const entryChannels: string[] = [];
  const headerIds: string[] = [];
  const selfLinks: string[] = [];
  let entryFields: XmlElement[] = [];
  let videoEntryIds = 0;

  for (const element of readXml(xml)) {
    const { path, localName, attributes, text } = element;
    if (
      (localName === 'entry' && (path !== 'feed/entry' || attributes.size > 0)) ||
      (localName === 'videoId' && path !== 'feed/entry/yt:videoId')
    ) {
      throw new Error(`the feed has an unexpected <${path}>`);
    }
    // Only ids count. Anyone can write this in a title or description.
    if (localName === 'id') {
      if (text.includes('&')) throw new Error('the feed has an escaped <id>');
      if (text.includes('yt:video:')) videoEntryIds += 1;
    }

    if (path === 'feed/entry') {
      const values = (name: string) =>
        entryFields.filter((field) => field.path === `feed/entry/${name}`).map((f) => f.text);
      // join() makes a missing or repeated field fail the comparison.
      const videoId = values('yt:videoId').join();
      if (!/^[\w-]{11}$/.test(videoId) || values('id').join() !== `yt:video:${videoId}`) {
        throw new Error('the feed has an entry without exactly one valid video id');
      }
      videoIds.push(videoId);
      entryChannels.push(values('yt:channelId').join());
      entryFields = [];
    } else if (path.startsWith('feed/entry/')) {
      entryFields.push(element);
    } else if (!FEED_HEADER_PATHS.has(path)) {
      throw new Error(`the feed has an unexpected <${path}>`);
    } else if (path === 'feed/yt:channelId') {
      headerIds.push(text);
    } else if (path === 'feed/id') {
      headerIds.push(afterPrefix(text, /^yt:channel:/));
    } else if (path === 'feed/author/uri') {
      headerIds.push(afterPrefix(text, CHANNEL_URL_PREFIX));
    } else if (path === 'feed/link') {
      const rel = attributes.get('rel');
      const href = attributes.get('href');
      if (href === undefined) throw new Error('the feed has a link we do not recognise');
      if (rel === 'self') selfLinks.push(href);
      else if (rel === 'alternate') headerIds.push(afterPrefix(href, CHANNEL_URL_PREFIX));
      else throw new Error('the feed has a link we do not recognise');
    }
  }
  if (videoEntryIds !== videoIds.length) {
    throw new Error('the feed has more video entries than we could read');
  }

  // The header's own ids decide, and must all agree. A collab's entry can belong to
  // another channel. The self link may only repeat the requested URL, so it's last.
  const bareId = channelId.replace(/^UC(?=[\w-]{22}$)/, '');
  const isChannel = (id: string) => id === channelId || id === bareId;
  const isFeedUrl = (url: string) => url.replace(/^http:/, 'https:') === channelRssUrl(channelId);
  const knownIds = headerIds.filter(Boolean);
  let named: boolean;
  if (knownIds.length > 0) named = knownIds.every(isChannel);
  else if (entryChannels.length > 0) named = entryChannels.every(isChannel);
  else named = selfLinks.length > 0 && selfLinks.every(isFeedUrl);
  if (!named) throw new Error(`the feed is not for channel "${channelId}"`);

  return [...new Set(videoIds)];
}

/**
 * Limits for reading one feed, including its body (#325). Each try has its own limit,
 * so one that hangs is retried. The total covers all three tries and the waits. If
 * the first two hang, the third still has at least 3 seconds. With about 77 channels,
 * the ingest job could still try them all in about 19 of its 30 minutes, even if every
 * feed hung.
 */
const RSS_TRY_TIMEOUT_MS = 5_000;
const RSS_TIMEOUT_MS = 15_000;
const RSS_RETRIES = 2;

/**
 * Fetch a channel's latest upload ids from its public RSS feed (no API key). Throws
 * if the feed still can't be read, or isn't valid, after the retries. The poll route
 * is the only caller.
 */
export function fetchChannelRssVideoIds(channelId: string): Promise<string[]> {
  const read = async (signal: AbortSignal) => {
    const res = await fetch(channelRssUrl(channelId), { signal });
    if (!res.ok) {
      // An unread body can keep its connection open. Nothing waits for this or needs
      // it to work, so it can't hold up the retry or the time limit.
      void Promise.resolve()
        .then(() => res.body?.cancel())
        .catch(() => {});
      throw new HttpError(
        res.status,
        `RSS HTTP ${res.status} ${res.statusText} for channel "${channelId}"`,
      );
    }
    return parseChannelFeed(await res.text(), channelId);
  };

  return withTimeLimit(RSS_TIMEOUT_MS, (total) =>
    withRetry(
      () =>
        withTimeLimit(RSS_TRY_TIMEOUT_MS, (perTry) => {
          const signal = AbortSignal.any([total, perTry]);
          return untilAborted(read(signal), signal);
        }),
      {
        retries: RSS_RETRIES,
        label: 'rss',
        signal: total,
        // Active channels are reported to get a 404 now and then.
        isRetryable: (error) =>
          (error instanceof HttpError && error.status === 404) || isRetryableError(error),
      },
    ),
  );
}
