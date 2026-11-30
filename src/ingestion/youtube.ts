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
      channelTitle?: string;
    };
    contentDetails?: { duration?: string };
    liveStreamingDetails?: { actualStartTime?: string };
  }>;
}

const errMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Strip an API key from a URL before it ever reaches a log line. */
const redactKey = (url: string): string => url.replace(/([?&]key=)[^&]+/g, '$1***');

async function fetchJsonOnce<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new HttpError(
      res.status,
      `HTTP ${res.status} ${res.statusText} — ${redactKey(url)} — ${body.slice(0, 300)}`,
    );
  }
  return (await res.json()) as T;
}

/**
 * GET/POST a JSON endpoint with exponential-backoff retries on 5xx, network and
 * parsing errors. A 4xx is NOT retried: not 403 `quotaExceeded` (the daily YouTube
 * quota is gone), and not 429 either, because this client doesn't read
 * `Retry-After`. It surfaces immediately so the caller can skip rather than spin.
 *
 * There is no time limit unless `init.signal` sets one. It covers the request, the
 * body, every retry and the waits between them.
 */
async function fetchJson<T>(url: string, init?: RequestInit, label = 'youtube'): Promise<T> {
  return withRetry(() => fetchJsonOnce<T>(url, init), {
    label,
    signal: init?.signal ?? undefined,
  });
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
   * we stopped waiting for, after any retries. An id that is only missing from a successful
   * response (deleted or private, for example) isn't a failure.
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
      page = await fetchJson<VideosListResponse>(
        youtubeUrl(
          'videos',
          {
            part: 'snippet,contentDetails,liveStreamingDetails',
            id: batch.join(','),
          },
          apiKey,
        ),
        signal && { signal },
      );
    } catch (error) {
      failedCount += batch.length;
      console.warn(
        `videos.list failed for a batch of ${batch.length} — skipping it: ${errMessage(error)}`,
      );
      continue;
    }

    for (const item of page.items ?? []) {
      const id = item.id;
      const title = item.snippet?.title?.trim();
      if (!id || !title) continue;
      videos.push({
        id,
        title,
        description: item.snippet?.description ?? '',
        channelTitle: item.snippet?.channelTitle ?? '',
        startedAt: item.liveStreamingDetails?.actualStartTime ?? item.snippet?.publishedAt ?? '',
        durationMin: isoDurationToMinutes(item.contentDetails?.duration),
      });
    }
  }

  return { videos, failedCount };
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
 * in `fetchJson`, which fails fast on a hard 429) so the sweep can categorise the
 * error — hard-quota vs. transient HTTP — and decide whether to stop.
 *
 * Reconcile **by id**: an id that no longer exists is simply omitted from `items`
 * (never positionally aligned), so the result may be shorter than the input.
 */
export async function fetchVideoStats(videoIds: string[], apiKey: string): Promise<VideoStats[]> {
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
 * (via the shared `withRetry`, which fails fast on a hard 429) so the sweep can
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

/**
 * Extract video ids from a YouTube channel RSS document, in feed order
 * (newest-first). Pure + regex-based so it needs no XML dependency and is
 * trivially testable. Exported for unit testing.
 */
export function parseRssVideoIds(xml: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const re = /<yt:videoId>([^<]+)<\/yt:videoId>/g;
  let m: RegExpExecArray | null;
  // biome-ignore lint/suspicious/noAssignInExpressions: standard RegExp.exec() iteration idiom.
  while ((m = re.exec(xml)) !== null) {
    const id = m[1].trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

/**
 * A channel id in one of the feed's own id fields: `<yt:channelId>`, `<id>`, or a
 * channel URL in the author's `<uri>` or a `<link>`. The self link has a different
 * URL, so it doesn't match. Each part stops at the next tag, which keeps this fast.
 */
const HEADER_CHANNEL_ID =
  /(?:<yt:channelId>\s*|<id>\s*yt:channel:|<uri>[^<>]*\/channel\/|<link\s[^<>]*href=["'][^"'<>]*\/channel\/)([\w-]+)/g;

/**
 * Check that `xml` is this channel's whole feed, and return its video ids. Throws if
 * it isn't, so that it can't pass as "no videos" (#325): an error or consent page, a
 * response that was cut off, a changed format, or another channel's feed. A feed
 * with no entries is fine.
 *
 * This isn't an XML parser. YouTube doesn't document this feed, so it only checks
 * what finding every video depends on, and accepts harmless differences. For
 * example, public parsers have seen channel ids that are empty or have no `UC`.
 * It doesn't understand CDATA or comments: tags inside them can make it reject a
 * valid feed, which fails visibly. Real feeds read in November 2026 had neither.
 */
export function parseChannelFeed(xml: string, channelId: string): string[] {
  // The first tag (not a declaration or comment) and the last closing tag.
  const firstTag = /<([A-Za-z_][\w:.-]*)/.exec(xml)?.[1];
  if (firstTag !== 'feed' || !/^<\/feed\s*>/.test(xml.slice(xml.lastIndexOf('</')))) {
    throw new Error('the response is not a complete feed');
  }

  // One pass, so that no input can make this slow. The time limits can't stop a regex.
  const entries: string[] = [];
  let header = '';
  let entryStart = -1;
  let entryEnd = 0;
  for (const { 0: tag, index } of xml.matchAll(/<entry[\s/>]|<\/entry\s*>/g)) {
    const opens = !tag.startsWith('</');
    if (opens && entryStart === -1) {
      entryStart = index;
    } else if (opens) {
      throw new Error('the feed has an entry inside another, or one that is cut off');
    } else if (entryStart !== -1) {
      header += xml.slice(entryEnd, entryStart);
      entryEnd = index + tag.length;
      entries.push(xml.slice(entryStart, entryEnd));
      entryStart = -1;
    }
  }
  header += xml.slice(entryEnd);
  if (entryStart !== -1 || entries.some((e) => parseRssVideoIds(e).length === 0)) {
    throw new Error('the feed has an entry that is cut off or has no video id');
  }

  // Only the feed's own id fields count, not its title or author name. Entries can
  // link to other channels, and a collab can belong to one. Some fields may be empty,
  // but the others must all agree.
  const bareId = channelId.replace(/^UC(?=[\w-]{22}$)/, '');
  const isChannel = (id: string | undefined) => id === channelId || id === bareId;
  const headerIds = Array.from(header.matchAll(HEADER_CHANNEL_ID), (match) => match[1]);
  let named: boolean;
  if (headerIds.length > 0) {
    named = headerIds.every(isChannel);
  } else if (entries.length > 0) {
    named = entries.every((e) => isChannel(/<yt:channelId>\s*([\w-]+)/.exec(e)?.[1]));
  } else {
    // The self link may only repeat the requested URL, so it's the last resort.
    named = isChannel(/<link\s[^<>]*\bchannel_id=([\w-]+)/.exec(header)?.[1]);
  }
  if (!named) throw new Error(`the feed is not for channel "${channelId}"`);

  return parseRssVideoIds(xml);
}

/**
 * Limits for reading one feed, including its body (#325). Each try has its own limit,
 * so one that hangs is retried. The total covers all three tries and the waits. If
 * the first two hang, the third still has at least 3 seconds. With about 73 channels,
 * the ingest job could still try them all in about 18 of its 30 minutes, even if every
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
