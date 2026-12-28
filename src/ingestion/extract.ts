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

import { UnusableAnswerError } from './quarantine';
import { classifyHardCap, HttpError, isRetryableError, withRetry } from './retry';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * Default Gemini model; override via the `GEMINI_MODEL` env or an explicit opt.
 * Since 2026-12-01, Google has sent `gemini-2.5-flash` requests to this model.
 * We name it here so we don't depend on that redirect (#349).
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

/**
 * The first model name that isn't blank, else the default. An env var can be set
 * but empty, and a blank name would make a broken request URL.
 */
export function resolveGeminiModel(...names: Array<string | undefined>): string {
  for (const name of names) {
    const trimmed = name?.trim();
    if (trimmed) return trimmed;
  }
  return DEFAULT_GEMINI_MODEL;
}

/** Cap the description so a pathological video can't blow up the request. */
export const MAX_DESCRIPTION_CHARS = 4000;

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

interface GeminiCandidate {
  /** `thought` marks a part that is the model's thinking, not its answer. */
  content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  finishReason?: string;
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  promptFeedback?: { blockReason?: string };
}

/**
 * Candidate-level `finishReason` values that mean the *response* was blocked
 * (content policy / recitation), as opposed to a normal `STOP`. These usually
 * arrive with no text. Any text that does come is never used (#349). They are
 * NON-DETERMINISTIC (a video blocked once routinely extracts fine on a later
 * attempt — measured 10/10 on a backfill-blocked video), and so deserve the same
 * retry treatment as a prompt-level `promptFeedback.blockReason`.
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

const UNEXPECTED_SHAPE = "Gemini's answer has an unexpected shape";

/**
 * A reason Gemini gave, such as `MAX_TOKENS`, made safe to put in an error. Errors
 * are saved and logged, so anything that doesn't look like one of Google's reason
 * names is left out: it could be text from the answer.
 */
function reasonName(reason: unknown): string {
  if (reason === undefined || reason === null) return 'none';
  return typeof reason === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(reason)
    ? reason
    : 'unrecognised';
}

/**
 * The content-level reason a response was blocked — a prompt-level block, or a
 * blocking candidate `finishReason` — else `undefined`. A response that wasn't
 * blocked can still be empty or incomplete, and neither is retried here.
 */
function blockReasonOf(data: GeminiResponse): string | undefined {
  if (data.promptFeedback?.blockReason) return reasonName(data.promptFeedback.blockReason);
  const finishReason = data.candidates?.[0]?.finishReason;
  if (finishReason && BLOCKING_FINISH_REASONS.has(finishReason)) {
    return `finishReason: ${finishReason}`;
  }
  return undefined;
}

/**
 * The answer's text: all of its parts joined, without any thought parts. The types
 * only describe what Google documents, so the real shape is checked here.
 */
function answerTextOf(candidate: GeminiCandidate | undefined): string {
  const parts: unknown = candidate?.content?.parts ?? [];
  if (!Array.isArray(parts)) throw new UnusableAnswerError(UNEXPECTED_SHAPE);
  return parts
    .map((part: unknown) => {
      if (typeof part !== 'object' || part === null) {
        throw new UnusableAnswerError(UNEXPECTED_SHAPE);
      }
      const { text, thought } = part as { text?: unknown; thought?: unknown };
      if (thought) return '';
      if (text !== undefined && text !== null && typeof text !== 'string') {
        throw new UnusableAnswerError(UNEXPECTED_SHAPE);
      }
      return text ?? '';
    })
    .join('');
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    participantIds: { type: 'ARRAY', items: { type: 'STRING' } },
    tags: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['participantIds', 'tags'],
};

/**
 * The longest answer Gemini may write, thinking included. It caps what one answer
 * can cost (about $0.0026 at the paid price). In the #349 check, the longest answer
 * was 64 tokens; this leaves room for a stream with many guests. A longer answer
 * stops with `MAX_TOKENS` and is rejected like any unfinished answer.
 */
export const MAX_OUTPUT_TOKENS = 1024;

/** Strip an API key from a URL or a response body before it ever reaches a log line. */
const redactKey = (text: string, key: string): string =>
  (key ? text.replaceAll(key, '***') : text).replace(/((?:^|[^a-z])key=)[^&\s"'<>]+/gi, '$1***');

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

/**
 * Read one list from Gemini's answer, with each entry trimmed. Blank and
 * non-string entries are dropped, but a list that is missing or has no non-blank
 * text is an error. This doesn't check that IDs are on the roster.
 *
 * The prompt always asks for the host and at least one tag, so an empty list isn't
 * a real answer. If we accepted it, the video would be saved as a solo stream or
 * tagged "other" (#349). Trimming here means padding can't hide a tag from the
 * music checks. They still run before case is normalised (#356).
 */
function readLabels(
  record: Record<string, unknown>,
  field: keyof ExtractedMetadata,
  strict = false,
): string[] {
  const value = record[field];
  if (strict && Array.isArray(value)) {
    if (value.some((v) => typeof v !== 'string' || v.trim() === '')) {
      throw new UnusableAnswerError(`Gemini's answer has an unusable entry in "${field}"`);
    }
  }
  const labels = Array.isArray(value)
    ? value
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter((v) => v !== '')
    : [];
  if (labels.length === 0)
    throw new UnusableAnswerError(`Gemini's answer has no usable "${field}"`);
  return labels;
}

/**
 * Parse Gemini's JSON reply into `ExtractedMetadata`, tolerating a stray code
 * fence. `strictParticipants` is the option of {@link ExtractOptions}. Throws an
 * `UnusableAnswerError` if the reply isn't a JSON object or either
 * list is unusable.
 */
export function parseExtractedMetadata(
  text: string,
  strictParticipants = false,
): ExtractedMetadata {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Not the original error, because its message can quote the answer.
    throw new UnusableAnswerError("Gemini's answer is not valid JSON");
  }
  if (typeof parsed !== 'object' || parsed === null) {
    throw new UnusableAnswerError('Gemini did not return a JSON object');
  }
  const record = parsed as Record<string, unknown>;
  return {
    participantIds: readLabels(record, 'participantIds', strictParticipants),
    tags: readLabels(record, 'tags'),
  };
}

/** Thrown instead of sending a Gemini request once a {@link GeminiCallBudget} is spent. */
export class GeminiCallBudgetExceededError extends Error {
  constructor(readonly limit: number) {
    super(`The Gemini request limit (${limit}) is reached`);
    this.name = 'GeminiCallBudgetExceededError';
  }
}

/**
 * A cap on HTTP requests to Gemini, shared by every extraction that is given it (#356).
 * Every request counts: each rung of the block ladder and each HTTP retry. A request
 * takes its place before it is sent, so parallel extractions can't go over the limit
 * together. Once it is spent, the next request throws
 * {@link GeminiCallBudgetExceededError} instead, and that error is never retried.
 */
export class GeminiCallBudget {
  #used = 0;

  constructor(readonly limit: number) {
    if (!Number.isInteger(limit) || limit < 0) {
      throw new RangeError(`A Gemini request limit must be a whole number ≥ 0, not ${limit}`);
    }
  }

  /** Requests sent so far. */
  get used(): number {
    return this.#used;
  }

  /** Count one request, or throw if the limit is already reached. */
  take(): void {
    if (this.#used >= this.limit) throw new GeminiCallBudgetExceededError(this.limit);
    this.#used += 1;
  }
}

export interface ExtractOptions {
  apiKey: string;
  model?: string;
  /** Counts every request, retries included, and stops at its limit. */
  budget?: GeminiCallBudget;
  /**
   * Throw the 422 on the first block, instead of asking again without the description.
   * For a caller that needs an answer based on the description (#336).
   */
  stopOnBlock?: boolean;
  /**
   * Reject an answer whose participant list has any entry that isn't text, instead of
   * dropping the entry. For a caller to whom a missing name means something (#336).
   */
  strictParticipants?: boolean;
}

/**
 * Issue one Gemini extraction request and return the raw response. Transient
 * failures (429 rate limit / 5xx / network) are retried with backoff; a permanent
 * 4xx is not. A hard-cap 429 (per-day quota) surfaces as a non-retryable HttpError
 * so the caller's spend-cap/quota abort can stop the run. Content-level outcomes
 * (a blocked prompt, an empty response) come back in the `GeminiResponse` for the
 * caller to interpret. The one exception is a 200 whose body isn't valid JSON. It's
 * retried like a transient failure, then counts as an unusable answer.
 */
async function requestExtraction(
  promptText: string,
  apiKey: string,
  model: string,
  budget: GeminiCallBudget | undefined,
): Promise<GeminiResponse | null> {
  const url = `${GEMINI_API_BASE}/${model}:generateContent?key=${apiKey}`;
  const requestBody = JSON.stringify({
    contents: [{ parts: [{ text: promptText }] }],
    safetySettings: SAFETY_SETTINGS,
    // No `temperature`: this model ignores it, and Google says later models will
    // return a 400 for it. The thinking level is left at its default, `minimal`.
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
  });

  // Retry transient failures (429 rate limit / 5xx / network) with backoff; a
  // permanent 4xx is not retried. Content-level issues (a blocked prompt, an
  // empty response) are handled by the caller so the video can be skipped instead
  // of re-spending on a doomed prompt.
  return withRetry(
    async () => {
      budget?.take();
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
          `Gemini HTTP ${res.status} ${res.statusText} — ${redactKey(url, apiKey)} — ${redactKey(body, apiKey).slice(0, 200)}`,
          retryAfterMs,
          // Classify here, where the WHOLE body is still in hand — the message
          // only carries its first 200 chars (#276).
          res.status === 429 && retryAfterMs === undefined ? classifyHardCap(body) : undefined,
        );
      }
      try {
        return (await res.json()) as GeminiResponse | null;
      } catch (error) {
        // Only for invalid JSON: if reading the body fails, that's a network error.
        // The original message can quote the answer.
        if (error instanceof SyntaxError) {
          throw new UnusableAnswerError("Gemini's response is not valid JSON");
        }
        throw error;
      }
    },
    // Rate limits (429) can persist for tens of seconds on a busy quota, so give
    // Gemini more attempts and a higher ceiling than the default.
    {
      label: 'gemini',
      retries: 8,
      maxMs: 90_000,
      // A spent budget stays spent: waiting and trying again can't help.
      isRetryable: (error) =>
        !(error instanceof GeminiCallBudgetExceededError) && isRetryableError(error),
    },
  );
}

/**
 * Read one response: either why it was blocked, or its metadata. Throws a 422 if
 * it's empty, or an `UnusableAnswerError` if it can't be used for another reason.
 *
 * This checks each shape instead of catching every error, so that a bug in our own
 * code never counts toward quarantine as a bad answer.
 */
function readAnswer(
  data: GeminiResponse | null,
  strictParticipants: boolean,
): { blocked: string } | { meta: ExtractedMetadata } {
  // JSON can be just `null`. Other values without these fields are read as empty.
  if (data === null) throw new UnusableAnswerError(UNEXPECTED_SHAPE);

  const blocked = blockReasonOf(data);
  if (blocked) return { blocked };

  const candidate = data.candidates?.[0];
  const text = answerTextOf(candidate);
  // Empty for a non-block reason: not retryable, so don't burn more attempts.
  if (!text) throw new HttpError(422, 'Gemini returned no text content');
  // Only STOP means the answer is complete. Google says a missing reason means
  // the model hasn't finished. Even if cut-off text is valid JSON, talents or
  // tags could be missing. Like broken JSON, this isn't retried here.
  if (candidate?.finishReason !== 'STOP') {
    throw new UnusableAnswerError(
      `Gemini's answer may be incomplete (finishReason: ${reasonName(candidate?.finishReason)})`,
    );
  }
  return { meta: parseExtractedMetadata(text, strictParticipants) };
}

/** Extra full-prompt attempts after the description-stripped retry also blocks. */
const BLOCK_PLAIN_RETRIES = 2;

/**
 * Ask Gemini for the fuzzy metadata of one video. Returns the raw model output
 * ({participantIds, tags}); the caller is responsible for filtering ids to the
 * roster and for normalising tags (`streamIngestSchema` does the latter at the
 * trust boundary). Throws on a transport error, or on a blocked, empty,
 * incomplete or invalid response. Blocked and empty ones are 422s, and the others
 * are `UnusableAnswerError`s. Both count toward quarantine (see `./quarantine`).
 *
 * Content-level blocks — a prompt-level `blockReason` OR a candidate-level
 * blocking `finishReason` (see `BLOCKING_FINISH_REASONS`) — walk a retry ladder
 * before giving up: once with the description stripped (the long EN/ID
 * boilerplate is the usual trigger, not the title), then `BLOCK_PLAIN_RETRIES`
 * plain re-sends, because the block is non-deterministic. The thrown error names
 * the block reason so the failure is diagnosable downstream.
 *
 * With `budget`, every request counts against it, and a spent budget throws
 * {@link GeminiCallBudgetExceededError} before the next request is sent.
 */
export async function extractStreamMetadata(
  video: ExtractInput,
  hostId: string,
  roster: Map<string, string>,
  { apiKey, model, budget, stopOnBlock = false, strictParticipants = false }: ExtractOptions,
): Promise<ExtractedMetadata> {
  const modelName = resolveGeminiModel(model);
  const fullPrompt = buildExtractionPrompt(video, hostId, roster);
  const strippedPrompt = buildExtractionPrompt({ ...video, description: '' }, hostId, roster);
  const attempts = stopOnBlock
    ? [fullPrompt]
    : [fullPrompt, strippedPrompt, ...Array(BLOCK_PLAIN_RETRIES).fill(fullPrompt)];

  let blockReason: string | undefined;
  for (const prompt of attempts) {
    const answer = readAnswer(
      await requestExtraction(prompt, apiKey, modelName, budget),
      strictParticipants,
    );
    if ('blocked' in answer) {
      blockReason = answer.blocked;
      continue; // blocked — fall through to the next rung
    }

    const { meta } = answer;
    // Deterministic backstops (#218, #280): the prompt-level rules alone are not
    // a guarantee — neither a long video without a title release signal nor a
    // declared song fragment can leave this choke point tagged cover/original,
    // on any ingestion or repair path.
    return { ...meta, tags: applyMusicCategoryGuards(meta.tags, video) };
  }

  throw new HttpError(422, `Gemini blocked the prompt (${blockReason})`);
}
