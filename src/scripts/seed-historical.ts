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
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { streamIngestSchema } from '@/app/api/ingest/schema';
import { upsertStreamTx } from '@/db/ingest-core';
import { schema, talents } from '@/db/schema';
import type { Stream, StreamKind } from '@/domain/types';

// Default to .env.local; set ENV_FILE=.env.production to target another DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-2.0-flash';
const DEFAULT_DELAY_MS = 1500;
/** YouTube caps `id`/`maxResults` batch endpoints at 50 items per call. */
const YT_PAGE_SIZE = 50;

// --------------------------------------------------------------------------
// CLI
// --------------------------------------------------------------------------

interface CliOptions {
  channel: string;
  host?: string;
  limit?: number;
  model: string;
  delayMs: number;
  dryRun: boolean;
}

const HELP = `Backfill a YouTube channel's historical streams into Postgres.

  npx tsx src/scripts/seed-historical.ts <channelId|@handle> [options]

  --channel <id|@handle>   Channel to backfill (or pass as the first argument).
  --host <talentId>        Roster id that hosts this channel (inferred if omitted).
  --limit <n>              Process at most N videos (newest first).
  --model <name>           Gemini model (default: env GEMINI_MODEL or ${DEFAULT_MODEL}).
  --delay <ms>             Throttle between Gemini calls (default: ${DEFAULT_DELAY_MS}).
  --dry-run                Fetch + extract + validate, but do not write to the DB.
  --help                   Show this help.

  Required env (.env.local): YOUTUBE_API_KEY, GEMINI_API_KEY, POSTGRES_URL.
  Env file: defaults to .env.local; set ENV_FILE=.env.production to override.
`;

function parseArgs(argv: string[]): CliOptions {
  let channel: string | undefined;
  let host: string | undefined;
  let limit: number | undefined;
  let model = process.env.GEMINI_MODEL ?? DEFAULT_MODEL;
  let delayMs = DEFAULT_DELAY_MS;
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
        if (!Number.isInteger(limit) || limit <= 0) throw new Error('--limit must be a positive integer');
        i += 1;
        break;
      }
      case '--model':
        model = next(i, arg);
        i += 1;
        break;
      case '--delay': {
        delayMs = Number.parseInt(next(i, arg), 10);
        if (!Number.isInteger(delayMs) || delayMs < 0) throw new Error('--delay must be a non-negative integer');
        i += 1;
        break;
      }
      case '--dry-run':
        dryRun = true;
        break;
      default:
        if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
        if (channel === undefined) channel = arg;
        else throw new Error(`Unexpected argument: ${arg}`);
    }
  }

  if (!channel) {
    throw new Error('A channel id (UC…) or @handle is required. See --help.');
  }
  return { channel, host, limit, model, delayMs, dryRun };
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

/** Strip an API key from a URL before it ever reaches a log line. */
const redactKey = (url: string): string => url.replace(/([?&]key=)[^&]+/g, '$1***');

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} ${res.statusText} — ${redactKey(url)} — ${body.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

/**
 * Convert an ISO-8601 duration (e.g. "PT1H30M5S") to whole minutes. Returns 0
 * for an unparseable or zero-length value — the caller treats that as "not a
 * finished stream" and skips it.
 */
function isoDurationToMinutes(iso: string | undefined): number {
  if (!iso) return 0;
  const match = iso.match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!match) return 0;
  const [, weeks, days, hours, minutes, seconds] = match;
  const total =
    Number(weeks ?? 0) * 7 * 24 * 60 +
    Number(days ?? 0) * 24 * 60 +
    Number(hours ?? 0) * 60 +
    Number(minutes ?? 0) +
    Number(seconds ?? 0) / 60;
  return Math.round(total);
}

const unique = <T>(items: T[]): T[] => Array.from(new Set(items));

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// --------------------------------------------------------------------------
// YouTube Data API
// --------------------------------------------------------------------------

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
    snippet?: { title?: string; description?: string; publishedAt?: string; channelTitle?: string };
    contentDetails?: { duration?: string };
    liveStreamingDetails?: { actualStartTime?: string };
  }>;
}

/** A YouTube video reduced to the fields this pipeline cares about. */
interface VideoDetails {
  id: string;
  title: string;
  description: string;
  channelTitle: string;
  /** Real stream start (live details) when available, else the upload time. */
  startedAt: string;
  durationMin: number;
}

function youtubeUrl(path: string, params: Record<string, string>, apiKey: string): string {
  const url = new URL(`${YOUTUBE_API_BASE}/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('key', apiKey);
  return url.toString();
}

/** Resolve a channel id (UC…) or @handle to its "uploads" playlist + title. */
async function resolveChannel(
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

/** Page through a playlist, returning video ids newest-first (up to `limit`). */
async function listPlaylistVideoIds(
  playlistId: string,
  apiKey: string,
  limit?: number,
): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;

  do {
    const params: Record<string, string> = {
      part: 'contentDetails',
      playlistId,
      maxResults: String(YT_PAGE_SIZE),
    };
    if (pageToken) params.pageToken = pageToken;

    const page = await fetchJson<PlaylistItemsResponse>(youtubeUrl('playlistItems', params, apiKey));
    for (const entry of page.items ?? []) {
      const videoId = entry.contentDetails?.videoId;
      if (videoId) ids.push(videoId);
      if (limit !== undefined && ids.length >= limit) return ids.slice(0, limit);
    }
    pageToken = page.nextPageToken;
  } while (pageToken);

  return ids;
}

/** Hydrate video ids (in batches of 50) into `VideoDetails`. */
async function fetchVideoDetails(videoIds: string[], apiKey: string): Promise<VideoDetails[]> {
  const details: VideoDetails[] = [];

  for (const batch of chunk(videoIds, YT_PAGE_SIZE)) {
    let page: VideosListResponse;
    try {
      page = await fetchJson<VideosListResponse>(
        youtubeUrl(
          'videos',
          { part: 'snippet,contentDetails,liveStreamingDetails', id: batch.join(',') },
          apiKey,
        ),
      );
    } catch (error) {
      console.warn(`  ! videos.list failed for a batch of ${batch.length} — skipping it:`, message(error));
      continue;
    }

    for (const item of page.items ?? []) {
      const id = item.id;
      const title = item.snippet?.title?.trim();
      if (!id || !title) continue;
      details.push({
        id,
        title,
        description: item.snippet?.description ?? '',
        channelTitle: item.snippet?.channelTitle ?? '',
        startedAt: item.liveStreamingDetails?.actualStartTime ?? item.snippet?.publishedAt ?? '',
        durationMin: isoDurationToMinutes(item.contentDetails?.duration),
      });
    }
  }

  return details;
}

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
      throw new Error(`--host "${explicit}" is not a known talent id. Known ids: ${[...roster.keys()].join(', ')}`);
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

// --------------------------------------------------------------------------
// Gemini extraction
// --------------------------------------------------------------------------

interface ExtractedMetadata {
  participantIds: string[];
  tags: string[];
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  promptFeedback?: { blockReason?: string };
}

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    participantIds: { type: 'ARRAY', items: { type: 'STRING' } },
    tags: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['participantIds', 'tags'],
};

function buildPrompt(video: VideoDetails, hostId: string, roster: Map<string, string>): string {
  const rosterLines = [...roster.entries()].map(([id, name]) => `- ${id}: ${name}`).join('\n');
  // Bound the description so a pathological video can't blow up the request.
  const description = video.description.slice(0, 4000);

  return `You label a Hololive livestream from its YouTube metadata.

Known talents (use ONLY these ids — never invent one):
${rosterLines}

The host of this stream is "${hostId}" and must always be included in participantIds.

Return JSON with two fields:
- "participantIds": the talent ids (from the list above) who appear in or co-host this stream, including the host. If it is a solo stream, this is just ["${hostId}"].
- "tags": 1-6 short, lowercase, topical tags (e.g. "minecraft", "karaoke", "apex", "collab"). No "#" and no spaces.

Video title: ${video.title}
Video description:
${description}`;
}

function parseExtracted(text: string): ExtractedMetadata {
  // The model is asked for raw JSON, but strip a stray ```json fence defensively.
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const parsed: unknown = JSON.parse(cleaned);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Gemini did not return a JSON object');
  }
  const record = parsed as Record<string, unknown>;
  const toStringArray = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  return {
    participantIds: toStringArray(record.participantIds),
    tags: toStringArray(record.tags),
  };
}

async function extractMetadata(
  video: VideoDetails,
  hostId: string,
  roster: Map<string, string>,
  apiKey: string,
  model: string,
): Promise<ExtractedMetadata> {
  const url = `${GEMINI_API_BASE}/${model}:generateContent?key=${apiKey}`;
  const data = await fetchJson<GeminiResponse>(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: buildPrompt(video, hostId, roster) }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      },
    }),
  });

  if (data.promptFeedback?.blockReason) {
    throw new Error(`Gemini blocked the prompt (${data.promptFeedback.blockReason})`);
  }
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned no text content');

  return parseExtracted(text);
}

// --------------------------------------------------------------------------
// Candidate assembly + main
// --------------------------------------------------------------------------

/** Build a strict `Stream` candidate by combining YouTube facts with Gemini's labels. */
function buildCandidate(
  video: VideoDetails,
  hostId: string,
  meta: ExtractedMetadata,
  rosterIds: Set<string>,
): Stream {
  // Keep only roster ids (no FK violations downstream), always include the host.
  const participantIds = unique([
    hostId,
    ...meta.participantIds.filter((id) => rosterIds.has(id)),
  ]);
  const kind: StreamKind = participantIds.length > 1 ? 'collab' : 'solo';
  const tags = unique(
    meta.tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0 && tag.length <= 64),
  ).slice(0, 64);

  return {
    id: video.id,
    title: video.title,
    hostId,
    startedAt: video.startedAt,
    durationMin: video.durationMin,
    kind,
    participantIds,
    tags,
  };
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const youtubeApiKey = requireEnv('YOUTUBE_API_KEY');
  const geminiApiKey = requireEnv('GEMINI_API_KEY');
  const connectionString = requireEnv('POSTGRES_URL');

  const pool = new Pool({ connectionString });
  const db = drizzle(pool, { schema });

  const counts = { fetched: 0, upserted: 0, skippedPreGemini: 0, geminiFailed: 0, invalid: 0, dbFailed: 0 };

  try {
    // The roster is our FK universe: hosts and participants must exist in it.
    const rosterRows = await db.select({ id: talents.id, name: talents.name }).from(talents);
    if (rosterRows.length === 0) {
      throw new Error('The `talents` table is empty. Run `npm run db:seed` first so hosts/participants can resolve.');
    }
    const roster = new Map(rosterRows.map((row) => [row.id, row.name]));
    const rosterIds = new Set(roster.keys());

    console.log(`Resolving channel "${options.channel}"…`);
    const { uploadsPlaylistId, channelTitle } = await resolveChannel(options.channel, youtubeApiKey);
    const hostId = resolveHost(options.host, channelTitle, roster);
    console.log(`Channel: ${channelTitle}  →  host: ${hostId}`);

    const videoIds = await listPlaylistVideoIds(uploadsPlaylistId, youtubeApiKey, options.limit);
    console.log(`Found ${videoIds.length} video(s). Hydrating details…`);
    const videos = await fetchVideoDetails(videoIds, youtubeApiKey);
    counts.fetched = videos.length;
    console.log(
      `Processing ${videos.length} video(s) with model "${options.model}"${options.dryRun ? ' (dry run)' : ''}…\n`,
    );

    let geminiCalls = 0;
    for (const video of videos) {
      // Zero-duration items are live/upcoming/unparseable — not finished streams.
      if (video.durationMin <= 0 || !video.startedAt) {
        counts.skippedPreGemini += 1;
        console.log(`  - skip ${video.id}: not a finished stream (no duration/start time)`);
        continue;
      }

      // Throttle Gemini calls to stay under rate limits during bulk processing.
      if (geminiCalls > 0) await sleep(options.delayMs);
      geminiCalls += 1;

      let meta: ExtractedMetadata;
      try {
        meta = await extractMetadata(video, hostId, roster, geminiApiKey, options.model);
      } catch (error) {
        counts.geminiFailed += 1;
        console.warn(`  ! skip ${video.id}: Gemini extraction failed — ${message(error)}`);
        continue;
      }

      const candidate = buildCandidate(video, hostId, meta, rosterIds);
      const parsed = streamIngestSchema.safeParse(candidate);
      if (!parsed.success) {
        counts.invalid += 1;
        const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
        console.warn(`  ! skip ${video.id}: validation failed — ${issues}`);
        continue;
      }

      if (options.dryRun) {
        counts.upserted += 1;
        console.log(
          `  ✓ [dry] ${video.id} "${parsed.data.title}" — ${parsed.data.kind}, ` +
            `${parsed.data.participantIds.length} participant(s), tags: [${parsed.data.tags.join(', ')}]`,
        );
        continue;
      }

      try {
        await db.transaction((tx) => upsertStreamTx(tx, parsed.data));
        counts.upserted += 1;
        console.log(`  ✓ ${video.id} "${parsed.data.title}" (${parsed.data.kind})`);
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`  ! skip ${video.id}: DB write failed — ${message(error)}`);
      }
    }
  } finally {
    await pool.end();
  }

  console.log(
    `\nDone. fetched=${counts.fetched} upserted=${counts.upserted} ` +
      `skipped=${counts.skippedPreGemini} geminiFailed=${counts.geminiFailed} ` +
      `invalid=${counts.invalid} dbFailed=${counts.dbFailed}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Historical seed failed:', message(error));
    process.exit(1);
  });
