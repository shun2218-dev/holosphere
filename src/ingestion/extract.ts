/**
 * Single source of truth for the LLM extraction step of ingestion.
 *
 * Both ingestion paths reuse this module so the prompt can never drift between
 * them: the historical backfill CLI (`src/scripts/seed-historical.ts`) and the
 * incremental webhook the scheduler drives. Deterministic fields (id, title,
 * start time, duration, kind) always come from the YouTube API — Gemini is asked
 * *only* for the fuzzy bits: which roster talents took part, and a few controlled
 * vocabulary tags (see `@/domain/tags`).
 *
 * Deliberately free of `server-only`/`@/db/client` so it runs in any context —
 * the Next.js server graph and standalone Node scripts (tsx) alike.
 */

import { MAX_TAGS, STREAM_CATEGORIES } from '@/domain/tag/tags';
import { applyMusicCategoryGuards, SONG_RELEASE_MAX_DURATION_MIN } from '@/domain/video/music';

import { classifyHardCap, HttpError, withRetry } from './retry';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * Default Gemini model; override via the `GEMINI_MODEL` env or an explicit opt.
 * `gemini-2.5-flash` is what the project's API key actually serves — the older
 * `gemini-2.0-flash` 404s for this key. Matches the model the n8n flow used.
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

/** Cap the description so a pathological video can't blow up the request. */
const MAX_DESCRIPTION_CHARS = 4000;

/**
 * A 429 `retryDelay` longer than this means a hard cap (e.g. a per-day quota whose
 * `retryDelay` is hours), not a transient per-minute throttle — not worth holding
 * the run for, so we surface it as non-retryable and let the caller stop.
 */
const HARD_CAP_RETRY_SECONDS = 300;

/**
 * The video fields the prompt needs. Deterministic fields are not asked of the
 * LLM — but `durationMin` is HANDED TO it as structural evidence: without it the
 * classifier has only title+description and mislabels ordinary long live streams
 * as `cover`/`original` off the 楽曲配信リンク description boilerplate (#218).
 */
export interface ExtractInput {
  title: string;
  description: string;
  durationMin: number;
}

/** The fuzzy metadata Gemini is responsible for. */
export interface ExtractedMetadata {
  participantIds: string[];
  tags: string[];
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
}

/**
 * Candidate-level `finishReason` values that mean the *response* was blocked
 * (content policy / recitation), as opposed to a normal `STOP`. These arrive with
 * no text, are NON-DETERMINISTIC (a video blocked once routinely extracts fine on
 * a later attempt — measured 10/10 on a backfill-blocked video), and so deserve
 * the same retry treatment as a prompt-level `promptFeedback.blockReason`.
 */
const BLOCKING_FINISH_REASONS = new Set([
  'PROHIBITED_CONTENT',
  'SAFETY',
  'RECITATION',
  'OTHER',
  'BLOCKLIST',
  'SPII',
]);

/**
 * `safetySettings` for the four configurable harm categories. PROHIBITED_CONTENT
 * (child safety) is NOT configurable and still blocks regardless — this only
 * widens the borderline non-child cases the filter would otherwise eat.
 */
const SAFETY_SETTINGS = [
  'HARM_CATEGORY_HARASSMENT',
  'HARM_CATEGORY_HATE_SPEECH',
  'HARM_CATEGORY_SEXUALLY_EXPLICIT',
  'HARM_CATEGORY_DANGEROUS_CONTENT',
].map((category) => ({ category, threshold: 'BLOCK_NONE' }));

/**
 * The content-level reason a response is unusable — a prompt-level block, or a
 * blocking candidate `finishReason` with no text — else `undefined` (the response
 * is either usable or empty for a non-block reason, which is not retryable).
 */
function blockReasonOf(data: GeminiResponse): string | undefined {
  if (data.promptFeedback?.blockReason) return data.promptFeedback.blockReason;
  const candidate = data.candidates?.[0];
  if (
    candidate?.finishReason &&
    BLOCKING_FINISH_REASONS.has(candidate.finishReason) &&
    !candidate.content?.parts?.[0]?.text
  ) {
    return `finishReason: ${candidate.finishReason}`;
  }
  return undefined;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    participantIds: { type: 'ARRAY', items: { type: 'STRING' } },
    tags: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['participantIds', 'tags'],
};

/** Strip an API key from a URL before it ever reaches a log line. */
const redactKey = (url: string): string => url.replace(/([?&]key=)[^&]+/g, '$1***');

/**
 * Build the extraction prompt. `roster` maps talent id → display name; the model
 * is constrained to those ids for `participantIds` and to the `STREAM_CATEGORIES`
 * controlled vocabulary for tags. Exported for unit testing.
 */
export function buildExtractionPrompt(
  video: ExtractInput,
  hostId: string,
  roster: Map<string, string>,
): string {
  const rosterLines = [...roster.entries()].map(([id, name]) => `- ${id}: ${name}`).join('\n');
  const description = video.description.slice(0, MAX_DESCRIPTION_CHARS);

  return `You label a Hololive livestream from its YouTube metadata.

Known talents (use ONLY these ids — never invent one):
${rosterLines}

The host of this stream is "${hostId}" and must always be included in participantIds.

Return JSON with two fields:
- "participantIds": the talent ids (from the list above) who appear in or co-host this stream, including the host. If it is a solo stream, this is just ["${hostId}"].
    * A talent named ONLY as the source of the content — the original artist of a
      song being "歌ってみた"/"covered"/"カバー", or whose song/choreography is being
      "踊ってみた"/danced to — is NOT a participant unless they actually appear in
      the stream. Crediting someone's song ("X / <song>", "<song> by X", "X先輩の曲")
      does not make X a participant. A real duet/group cover where both perform
      together DOES include all performers.
    * Some channels paste a standard list of profile/social links for the host's
      generation-mates (or unit) into many descriptions. Being in such a list is
      not, by itself, evidence that someone took part. Neither are the list's own
      names, handles and "Support <unit>" heading. This rule covers ONLY such
      lists, and never outweighs a sign that someone took part.
      Any such sign counts, in any language and anywhere in the title or
      description. Examples, NOT a complete list: a nickname, or a unit name used
      for who is taking part; guest, collab or "with"; a POV/視点 heading; a cast
      or singer credit; an @mention; wording for the group or the number of
      people. The song-source rule above still applies.
      A list presented as this video's guests, members or POVs IS evidence for
      the people in it. If it is unclear whether a list is standard text or this
      video's participants, INCLUDE the people in it.
- "tags": 1 to ${MAX_TAGS} items total, built like this:
    * Include 1-2 MAIN CATEGORY tags, spelled EXACTLY as in this fixed list:
      ${STREAM_CATEGORIES.join(' | ')}
    * You MAY add specific SUB-TAG(s) naming the actual content (a game / work /
      project), but the WHOLE array must be at most ${MAX_TAGS} items.
    * Normalise each sub-tag to its single most common OFFICIAL name (e.g.
      "Minecraft", not "マイクラ"/"MineCraft"/"mc"; "Dragon Quest VI", not "DQ6").
      Do NOT translate generic words — keep them in the original language
      (金策 stays 金策, never "economy").
    * Categorise by ACTUAL content, never by format: a real-world event (horse
      racing, sports, talk, a watch-along) is NOT a game — use "other" plus a
      specific sub-tag, never "game".
    * "cover" and "original" are SUNG SONG-RELEASE categories only: "cover" means
      a released sung-cover (歌ってみた) video — the talent SINGS it; "original"
      means a released original-SONG video (MV, official audio, a live cut of
      that song). Do NOT
      use them for announcements/告知, anniversary/記念 or milestone celebration
      streams, outfit/costume reveal (お披露目) or announcement streams — even
      when a new song or 歌ってみた is PREMIERED or played during the stream,
      the stream itself is not the release — chat ABOUT music, making-of /
      after-talk videos, animation
      works that are not a song release, or BGM / study-mix / OST compilations
      that just play existing tracks (作業用BGM etc. — even of the talent's own
      songs) — categorise those by what they ARE ("other", "chatting", …) with
      a specific sub-tag. (A medley the talent actually SINGS is still a
      "cover"/"original" release.)
    * "dance" is the DANCE-COVER category (踊ってみた / dance cover / MMD-style
      choreography video): the talent DANCES to a song rather than singing it.
      Use "dance" ALONE for a pure dance cover — never "cover", which would claim
      they sang it. If the talent BOTH sings and dances (歌って踊ってみた), use
      BOTH "cover" and "dance". A dance video's sub-tag is still the song's
      official title, under the same rules as below.
    * The test is whether they perform the WHOLE song. A video whose title says
      it does only part of one (「サビだけ」/「サビのみ」 — chorus only) is a
      fragment: categorise it by what it is, not as a release. But raw or
      unfinished audio and unusual camera work do NOT make it a fragment —
      生歌 (live/unmixed vocals), 一発撮り / 一発録り (one take), MIXなし,
      推しカメラ / FanCam (one performer's camera angle on a live) and a
      公式切り抜き of a live performance all cover the whole song, so they ARE
      "cover"/"original" (or "dance") releases.
    * A released "cover"/"original" is a SHORT video — one song, at most
      ~${SONG_RELEASE_MAX_DURATION_MIN} minutes. A LONGER video is practically never the release
      itself: song streaming-service links in the description
      (楽曲各配信サービスリンク, lnk.to, …) are promotional BOILERPLATE, not
      evidence — use the video length below and classify the stream by what
      actually happens in it.
    * For a "cover"/"original" video the sub-tag is the song's OFFICIAL TITLE
      (e.g. "オドループ", "Stellar Stellar") — the one song, spelled as
      officially released. NEVER a lyric line or catchphrase from the song,
      and never a format word ("MV", "animation", "anniversary"). If the
      official title cannot be determined from the metadata, omit the sub-tag
      rather than guessing.
    * NEVER include a talent name, "hololive", "VTuber", "ゲーム実況", or any
      generic SEO/format word (e.g. "stream", "live", "gaming_stream", "collab").

Video title: ${video.title}
Video length: ${video.durationMin} minutes
Video description:
${description}`;
}

/** Parse Gemini's JSON reply into `ExtractedMetadata`, tolerating a stray code fence. */
export function parseExtractedMetadata(text: string): ExtractedMetadata {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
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

export interface ExtractOptions {
  apiKey: string;
  model?: string;
}

/**
 * Issue one Gemini extraction request and return the raw response. Transient
 * failures (429 rate limit / 5xx / network) are retried with backoff; a permanent
 * 4xx is not. A hard-cap 429 (per-day quota) surfaces as a non-retryable HttpError
 * so the caller's spend-cap/quota abort can stop the run. Content-level outcomes
 * (a blocked prompt, an empty response) come back in the `GeminiResponse` for the
 * caller to interpret.
 */
async function requestExtraction(
  promptText: string,
  apiKey: string,
  model: string,
): Promise<GeminiResponse> {
  const url = `${GEMINI_API_BASE}/${model}:generateContent?key=${apiKey}`;
  const requestBody = JSON.stringify({
    contents: [{ parts: [{ text: promptText }] }],
    safetySettings: SAFETY_SETTINGS,
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  // Retry transient failures (429 rate limit / 5xx / network) with backoff; a
  // permanent 4xx is not retried. Content-level issues (a blocked prompt, an
  // empty response) are handled by the caller so the video can be skipped instead
  // of re-spending on a doomed prompt.
  return withRetry(
    async () => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: requestBody,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        // A transient throttle carries a short `retryDelay` (e.g. "37s") — honour it.
        // A per-day quota also carries a `retryDelay`, but one measured in HOURS;
        // treat that (or any per-day metric) as a hard cap by NOT passing a
        // retryAfterMs, so `isRetryableError` fails it fast and the run can stop.
        const match = body.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/);
        const retrySeconds = match ? Number(match[1]) : undefined;
        const hardCap =
          /per[_-]?day/i.test(body) ||
          (retrySeconds !== undefined && retrySeconds > HARD_CAP_RETRY_SECONDS);
        const retryAfterMs =
          !hardCap && retrySeconds !== undefined ? Math.ceil(retrySeconds * 1000) : undefined;
        throw new HttpError(
          res.status,
          `Gemini HTTP ${res.status} ${res.statusText} — ${redactKey(url)} — ${body.slice(0, 200)}`,
          retryAfterMs,
          // Classify here, where the WHOLE body is still in hand — the message
          // only carries its first 200 chars (#276).
          res.status === 429 && retryAfterMs === undefined ? classifyHardCap(body) : undefined,
        );
      }
      return (await res.json()) as GeminiResponse;
    },
    // Rate limits (429) can persist for tens of seconds on a busy quota, so give
    // Gemini more attempts and a higher ceiling than the default.
    { label: 'gemini', retries: 8, maxMs: 90_000 },
  );
}

/** Extra full-prompt attempts after the description-stripped retry also blocks. */
const BLOCK_PLAIN_RETRIES = 2;

/**
 * Ask Gemini for the fuzzy metadata of one video. Returns the raw model output
 * ({participantIds, tags}); the caller is responsible for filtering ids to the
 * roster and for normalising tags (`streamIngestSchema` does the latter at the
 * trust boundary). Throws on a transport error or a blocked/empty response.
 *
 * Content-level blocks — a prompt-level `blockReason` OR a candidate-level
 * blocking `finishReason` (see `BLOCKING_FINISH_REASONS`) — walk a retry ladder
 * before giving up: once with the description stripped (the long EN/ID
 * boilerplate is the usual trigger, not the title), then `BLOCK_PLAIN_RETRIES`
 * plain re-sends, because the block is non-deterministic. The thrown error names
 * the block reason so the failure is diagnosable downstream.
 */
export async function extractStreamMetadata(
  video: ExtractInput,
  hostId: string,
  roster: Map<string, string>,
  { apiKey, model = DEFAULT_GEMINI_MODEL }: ExtractOptions,
): Promise<ExtractedMetadata> {
  const fullPrompt = buildExtractionPrompt(video, hostId, roster);
  const strippedPrompt = buildExtractionPrompt({ ...video, description: '' }, hostId, roster);
  const attempts = [fullPrompt, strippedPrompt, ...Array(BLOCK_PLAIN_RETRIES).fill(fullPrompt)];

  let blockReason: string | undefined;
  for (const prompt of attempts) {
    const data = await requestExtraction(prompt, apiKey, model);

    blockReason = blockReasonOf(data);
    if (blockReason) continue; // blocked — fall through to the next rung

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    // Empty for a non-block reason: not retryable, so don't burn more attempts.
    if (!text) throw new HttpError(422, 'Gemini returned no text content');
    const meta = parseExtractedMetadata(text);
    // Deterministic backstops (#218, #280): the prompt-level rules alone are not
    // a guarantee — neither a long video without a title release signal nor a
    // declared song fragment can leave this choke point tagged cover/original,
    // on any ingestion or repair path.
    return { ...meta, tags: applyMusicCategoryGuards(meta.tags, video) };
  }

  throw new HttpError(422, `Gemini blocked the prompt (${blockReason})`);
}
