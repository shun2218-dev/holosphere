import { afterEach, describe, expect, it, vi } from 'vitest';

import { streamIngestSchema } from '@/app/api/ingest/schema';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import * as music from '@/domain/video/music';

import { buildStreamCandidate } from './candidate';
import {
  buildExtractionPrompt,
  DEFAULT_GEMINI_MODEL,
  extractStreamMetadata,
  GeminiCallBudget,
  GeminiCallBudgetExceededError,
  parseExtractedMetadata,
  resolveGeminiModel,
} from './extract';
import { isExtractionContentFailure, UnusableAnswerError } from './quarantine';
import { HttpError, hardCapReasonOf } from './retry';

const roster = new Map([
  ['pekora', 'Usada Pekora'],
  ['botan', 'Shishiro Botan'],
]);

describe('buildExtractionPrompt', () => {
  const prompt = buildExtractionPrompt(
    { title: '【Minecraft】building', description: 'collab with botan', durationMin: 57 },
    'pekora',
    roster,
  );

  it('lists every roster id with its display name', () => {
    expect(prompt).toContain('- pekora: Usada Pekora');
    expect(prompt).toContain('- botan: Shishiro Botan');
  });

  it('pins the host and embeds the controlled category vocabulary', () => {
    expect(prompt).toContain('The host of this stream is "pekora"');
    for (const category of STREAM_CATEGORIES) expect(prompt).toContain(category);
  });

  it('includes the video title and description', () => {
    expect(prompt).toContain('【Minecraft】building');
    expect(prompt).toContain('collab with botan');
  });

  // #201 (epic #198) — the rules that keep the music slice honest. Assert the
  // load-bearing phrases, not the full wording, so copy edits stay cheap while
  // a rule silently disappearing still fails the build.
  it('restricts cover/original to song releases (#201)', () => {
    expect(prompt).toContain('SONG-RELEASE categories only');
    expect(prompt).toContain('anniversary/記念');
    expect(prompt).toContain('animation\n      works that are not a song release');
  });

  it('excludes reveal/announcement streams that merely premiere a song (#216)', () => {
    expect(prompt).toContain('outfit/costume reveal (お披露目)');
    expect(prompt).toContain('PREMIERED or played during the stream');
    expect(prompt).toContain('the stream itself is not the release');
  });

  it('excludes BGM/OST compilations but keeps sung medleys (#203)', () => {
    expect(prompt).toContain('BGM / study-mix / OST compilations');
    expect(prompt).toContain('作業用BGM');
    expect(prompt).toContain('A medley the talent actually SINGS');
  });

  it('hands the runtime to the model and rules out long videos as releases (#218)', () => {
    expect(prompt).toContain('Video length: 57 minutes');
    expect(prompt).toContain('is a SHORT video');
    expect(prompt).toContain('promotional BOILERPLATE, not');
  });

  it('rules out song fragments while keeping raw/alternate-angle takes (#280)', () => {
    expect(prompt).toContain('whether they perform the WHOLE song');
    expect(prompt).toContain('サビだけ');
    // Both halves matter: stating only the exclusion makes the model sweep in
    // the neighbouring formats, which are ~150 real performances.
    expect(prompt).toContain('do NOT make it a fragment');
    expect(prompt).toContain('推しカメラ / FanCam');
  });

  it('demands the official song title as the sub-tag — never a lyric (#201)', () => {
    expect(prompt).toContain("the song's OFFICIAL TITLE");
    expect(prompt).toContain('NEVER a lyric line');
    expect(prompt).toContain('omit the sub-tag');
  });

  it('caps an over-long description', () => {
    const long = buildExtractionPrompt(
      { title: 't', description: 'x'.repeat(10_000), durationMin: 1 },
      'pekora',
      roster,
    );
    expect(long).toContain('x'.repeat(4000));
    expect(long).not.toContain('x'.repeat(4001));
  });
});

describe('parseExtractedMetadata', () => {
  it('parses a plain JSON object', () => {
    expect(parseExtractedMetadata('{"participantIds":["pekora"],"tags":["game"]}')).toEqual({
      participantIds: ['pekora'],
      tags: ['game'],
    });
  });

  it('tolerates a ```json code fence', () => {
    expect(
      parseExtractedMetadata('```json\n{"participantIds":["pekora"],"tags":["game"]}\n```'),
    ).toEqual({
      participantIds: ['pekora'],
      tags: ['game'],
    });
  });

  it('drops non-string array entries defensively', () => {
    expect(parseExtractedMetadata('{"participantIds":["pekora",1,null],"tags":["game"]}')).toEqual({
      participantIds: ['pekora'],
      tags: ['game'],
    });
  });

  it('throws on a non-object payload', () => {
    expect(() => parseExtractedMetadata('"nope"')).toThrow(/did not return a JSON object/);
  });

  // #349: each of these used to become an empty list, so the video was saved as a
  // solo stream or tagged "other".
  it.each([
    ['participantIds', '{"tags":["game"]}'],
    ['participantIds', '{"participantIds":"pekora","tags":["game"]}'],
    ['participantIds', '{"participantIds":[],"tags":["game"]}'],
    ['participantIds', '{"participantIds":[1,null],"tags":["game"]}'],
    ['tags', '{"participantIds":["pekora"]}'],
    ['tags', '{"participantIds":["pekora"],"tags":null}'],
    ['tags', '{"participantIds":["pekora"],"tags":[]}'],
    ['tags', '{"participantIds":["pekora"],"tags":[" "]}'],
  ])('throws when %s is missing or has nothing usable: %s', (field, reply) => {
    expect(() => parseExtractedMetadata(reply)).toThrow(`no usable "${field}"`);
  });
});

describe('resolveGeminiModel', () => {
  it('names the current model instead of relying on the redirect (#349)', () => {
    expect(DEFAULT_GEMINI_MODEL).toBe('gemini-3.5-flash-lite');
  });

  it('takes the first name that is not blank, trimmed', () => {
    expect(resolveGeminiModel(' from-flag ', 'from-env')).toBe('from-flag');
    expect(resolveGeminiModel(undefined, 'from-env')).toBe('from-env');
    expect(resolveGeminiModel('', 'from-env')).toBe('from-env');
  });

  it('uses the default when every name is missing or blank', () => {
    expect(resolveGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveGeminiModel(undefined, '', '  ')).toBe(DEFAULT_GEMINI_MODEL);
  });
});

describe('extractStreamMetadata (title-only fallback on content block)', () => {
  // Distinctive marker only present when the description is sent — lets us assert
  // the fallback retry actually stripped it.
  const DESCRIPTION = 'PROHIBITED_BOILERPLATE_MARKER';
  const video = { title: '【Karaoke】singing', description: DESCRIPTION, durationMin: 5 };
  const opts = { apiKey: 'test-key' };

  const geminiOk = (payload: unknown) => ({ ok: true, json: async () => payload });
  const blocked = geminiOk({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } });
  const valid = geminiOk({
    candidates: [
      {
        finishReason: 'STOP',
        content: { parts: [{ text: '{"participantIds":["x"],"tags":["other"]}' }] },
      },
    ],
  });

  afterEach(() => vi.unstubAllGlobals());

  it('sends the full prompt and returns metadata when the first attempt is not blocked', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractStreamMetadata(video, 'pekora', roster, opts);

    expect(result).toEqual({ participantIds: ['x'], tags: ['other'] });
    // No content block → no fallback: exactly one request, description intact.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain(DESCRIPTION);
  });

  it('takes the API key out of an error, also where the response repeats it', async () => {
    const body = 'bad request: key=test-key, or test-key';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 400 })));
    const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);
    expect(String(error)).toContain('bad request');
    expect(String(error)).not.toContain('test-key');
  });

  it.each([
    ['an object', '["x", {"id": "y"}]'],
    ['null', '["x", null]'],
    ['a blank', '["x", " "]'],
  ])('with strictParticipants, rejects a list with %s in it (#336)', async (_, ids) => {
    const text = `{"participantIds":${ids},"tags":["other"]}`;
    const answer = { finishReason: 'STOP', content: { parts: [{ text }] } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(geminiOk({ candidates: [answer] })));

    // Ingestion doesn't set it, and still drops the entry.
    const loose = await extractStreamMetadata(video, 'pekora', roster, opts);
    expect(loose.participantIds).toEqual(['x']);
    const strict = { ...opts, strictParticipants: true };
    const error = await extractStreamMetadata(video, 'pekora', roster, strict).catch((e) => e);
    expect(isExtractionContentFailure(error)).toBe(true);
    expect(String(error)).not.toContain('"y"');
  });

  it('with stopOnBlock, never asks without the description (#336)', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(blocked).mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractStreamMetadata(video, 'pekora', roster, {
      ...opts,
      stopOnBlock: true,
    }).catch((e) => e);

    expect(isExtractionContentFailure(error)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain(DESCRIPTION);
  });

  it('retries once title-only when the first attempt is content-blocked', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(blocked).mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractStreamMetadata(video, 'pekora', roster, opts);

    expect(result).toEqual({ participantIds: ['x'], tags: ['other'] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // First request carried the description; the title-only retry must not.
    const firstBody = String(fetchMock.mock.calls[0]?.[1]?.body);
    const secondBody = String(fetchMock.mock.calls[1]?.[1]?.body);
    expect(firstBody).toContain(DESCRIPTION);
    expect(secondBody).not.toContain(DESCRIPTION);
  });

  it('walks the whole ladder (stripped + 2 plain re-attempts) before giving up on a prompt block', async () => {
    const fetchMock = vi.fn().mockResolvedValue(blocked);
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toThrow(
      /Gemini blocked the prompt \(PROHIBITED_CONTENT\)/,
    );
    // full → stripped → 2 plain re-attempts: the block is non-deterministic, so
    // a couple of plain re-sends routinely recover a video the filter ate once.
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const bodies = fetchMock.mock.calls.map((call) => String(call[1]?.body));
    expect(bodies[1]).not.toContain(DESCRIPTION); // the stripped rung
    expect(bodies[2]).toContain(DESCRIPTION); // plain re-attempts carry the description
    expect(bodies[3]).toContain(DESCRIPTION);
  });

  it('sends BLOCK_NONE safetySettings for the four configurable harm categories', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    await extractStreamMetadata(video, 'pekora', roster, opts);

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.safetySettings).toHaveLength(4);
    expect(body.safetySettings).toContainEqual({
      category: 'HARM_CATEGORY_HARASSMENT',
      threshold: 'BLOCK_NONE',
    });
    expect(
      body.safetySettings.every((s: { threshold: string }) => s.threshold === 'BLOCK_NONE'),
    ).toBe(true);
  });

  // Candidate-level blocks: the response (not the prompt) is eaten by the safety
  // filter — `finishReason: PROHIBITED_CONTENT/SAFETY/…` with no text. These were
  // previously misreported as "no text content" with NO retry; they must walk the
  // same ladder as a prompt-level block because they are just as non-deterministic.
  const candidateBlocked = (finishReason: string) => geminiOk({ candidates: [{ finishReason }] });

  it('retries a candidate-level PROHIBITED_CONTENT block and recovers on the stripped rung', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(candidateBlocked('PROHIBITED_CONTENT'))
      .mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractStreamMetadata(video, 'pekora', roster, opts);

    expect(result).toEqual({ participantIds: ['x'], tags: ['other'] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[1]?.body)).not.toContain(DESCRIPTION);
  });

  it('recovers from a candidate-level SAFETY block on a plain re-attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(candidateBlocked('SAFETY'))
      .mockResolvedValueOnce(candidateBlocked('SAFETY'))
      .mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractStreamMetadata(video, 'pekora', roster, opts);

    expect(result).toEqual({ participantIds: ['x'], tags: ['other'] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    // The third rung is a plain re-attempt: the full description is back.
    expect(String(fetchMock.mock.calls[2]?.[1]?.body)).toContain(DESCRIPTION);
  });

  it('names the finishReason when every rung of the ladder is candidate-blocked', async () => {
    const fetchMock = vi.fn().mockResolvedValue(candidateBlocked('RECITATION'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toThrow(
      /finishReason: RECITATION/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('does not retry a genuinely empty response (no block indication)', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(geminiOk({ candidates: [{}] }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toThrow(
      /no text content/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('treats a normal STOP finish with text as a success, not a block', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      geminiOk({
        candidates: [
          {
            finishReason: 'STOP',
            content: { parts: [{ text: '{"participantIds":["x"],"tags":["other"]}' }] },
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).resolves.toEqual({
      participantIds: ['x'],
      tags: ['other'],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // #218 — the deterministic duration guard runs at this choke point so every
  // ingestion/repair path shares it: a long video without a title release
  // signal can never come out tagged cover/original, whatever the model says.
  it('strips an implausible cover tag from a long stream (楽曲リンク boilerplate class, #218)', async () => {
    const coverReply = geminiOk({
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ text: '{"participantIds":["x"],"tags":["cover"]}' }] },
        },
      ],
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(coverReply);
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractStreamMetadata(
      {
        title: '【#生スバル】沈黙のスバおか',
        description: '楽曲各配信サービスリンク',
        durationMin: 57,
      },
      'pekora',
      roster,
      opts,
    );

    expect(result.tags).toEqual(['other']);
  });

  it('keeps cover on a long stream whose title itself announces the release (#218)', async () => {
    const coverReply = geminiOk({
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ text: '{"participantIds":["x"],"tags":["cover"]}' }] },
        },
      ],
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(coverReply);
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractStreamMetadata(
      { title: '【歌ってみた】アニソンメドレー', description: '', durationMin: 57 },
      'pekora',
      roster,
      opts,
    );

    expect(result.tags).toEqual(['cover']);
  });

  // #349: the request and how its answer is read.
  const COMPLETE_JSON = '{"participantIds":["x"],"tags":["other"]}';
  const answer = (finishReason: string | undefined, parts: unknown[]) =>
    geminiOk({ candidates: [{ finishReason, content: { parts } }] });

  it('sends only the JSON settings and the output cap, with no temperature or thinking level', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    await extractStreamMetadata(video, 'pekora', roster, opts);

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(Object.keys(body).sort()).toEqual(['contents', 'generationConfig', 'safetySettings']);
    expect(body.generationConfig).toEqual({
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          participantIds: { type: 'ARRAY', items: { type: 'STRING' } },
          tags: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['participantIds', 'tags'],
      },
      maxOutputTokens: 1024,
    });
  });

  it.each([
    ['not set', undefined, 'gemini-3.5-flash-lite'],
    ['empty', '', 'gemini-3.5-flash-lite'],
    ['set', 'some-model', 'some-model'],
  ])('builds the URL when the model is %s', async (_case, model, expected) => {
    const fetchMock = vi.fn().mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    await extractStreamMetadata(video, 'pekora', roster, { ...opts, model });

    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(`/models/${expected}:generateContent?`);
  });

  it('joins an answer that is split across parts', async () => {
    const parts = [
      { text: COMPLETE_JSON.slice(0, 20) },
      { text: COMPLETE_JSON.slice(20) },
      { thoughtSignature: 'opaque' },
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(answer('STOP', parts)));

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).resolves.toEqual({
      participantIds: ['x'],
      tags: ['other'],
    });
  });

  it('never reads a thought part as the answer', async () => {
    const thought = { text: '{"participantIds":["wrong"],"tags":["game"]}', thought: true };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer('STOP', [thought, { text: COMPLETE_JSON }]))
      .mockResolvedValueOnce(answer('STOP', [thought]));
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).resolves.toEqual({
      participantIds: ['x'],
      tags: ['other'],
    });
    // With only thoughts, there is no answer.
    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toThrow(
      /no text content/,
    );
  });

  it.each([
    'MAX_TOKENS',
    'LANGUAGE',
    'MALFORMED_RESPONSE',
    undefined,
  ])('rejects an answer that ended with %s, even if it is valid JSON', async (finishReason) => {
    const fetchMock = vi.fn().mockResolvedValue(answer(finishReason, [{ text: COMPLETE_JSON }]));
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

    expect(error).toBeInstanceOf(UnusableAnswerError);
    expect((error as Error).message).toBe(
      `Gemini's answer may be incomplete (finishReason: ${finishReason ?? 'none'})`,
    );
    // Handled like broken JSON: one request, and it counts toward quarantine (#355).
    expect(isExtractionContentFailure(error)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Each one uses a single request and counts toward quarantine (#355). The messages
  // are saved, so they're fixed and never quote the answer.
  it.each([
    [
      'a missing participant list',
      '{"tags":["game"]}',
      'Gemini\'s answer has no usable "participantIds"',
    ],
    [
      'a missing tag list',
      '{"participantIds":["pekora"]}',
      'Gemini\'s answer has no usable "tags"',
    ],
    [
      'an empty participant list',
      '{"participantIds":[],"tags":["game"]}',
      'Gemini\'s answer has no usable "participantIds"',
    ],
    [
      'an empty tag list',
      '{"participantIds":["pekora"],"tags":[]}',
      'Gemini\'s answer has no usable "tags"',
    ],
    ['a JSON string', '"nope"', 'Gemini did not return a JSON object'],
    ['a JSON null', 'null', 'Gemini did not return a JSON object'],
    ['a JSON array', '[]', 'Gemini\'s answer has no usable "participantIds"'],
    [
      'broken JSON',
      '{"participantIds":["pekora"],"tags":["ga',
      "Gemini's answer is not valid JSON",
    ],
    ['text that is not JSON', 'SECRET\0TEXT', "Gemini's answer is not valid JSON"],
  ])('rejects %s after one request, and counts it', async (_case, text, reason) => {
    const fetchMock = vi.fn().mockResolvedValue(answer('STOP', [{ text }]));
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

    expect(error).toBeInstanceOf(UnusableAnswerError);
    expect((error as Error).message).toBe(reason);
    expect(isExtractionContentFailure(error)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  const withParts = (parts: unknown) => ({
    candidates: [{ finishReason: 'STOP', content: { parts } }],
  });
  it.each([
    ['null', null],
    ['parts that are an object', withParts({ text: COMPLETE_JSON })],
    ['parts that are text', withParts(COMPLETE_JSON)],
    ['a null part', withParts([null])],
    ['a part that is text', withParts([COMPLETE_JSON])],
    ['part text that is an object', withParts([{ text: { toString: 'SECRET' } }])],
    ['part text that is a list', withParts([{ text: [COMPLETE_JSON] }])],
  ])('rejects a response with the wrong shape after one request: %s', async (_case, payload) => {
    const fetchMock = vi.fn().mockResolvedValue(geminiOk(payload));
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

    expect(error).toBeInstanceOf(UnusableAnswerError);
    expect((error as Error).message).toBe("Gemini's answer has an unexpected shape");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each<[string, unknown]>([
    ['text', 'SECRET answer text'],
    ['a list', ['SECRET']],
    ['an object', { toString: 'SECRET' }],
    ['longer than 64 characters', 'S'.repeat(65)],
  ])('leaves a reason that is %s out of the messages', async (_case, reason) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        geminiOk({
          candidates: [{ finishReason: reason, content: { parts: [{ text: COMPLETE_JSON }] } }],
        }),
      )
      .mockResolvedValue(geminiOk({ promptFeedback: { blockReason: reason } }));
    vi.stubGlobal('fetch', fetchMock);

    const incomplete = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);
    const blockedError = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

    expect(incomplete).toBeInstanceOf(UnusableAnswerError);
    expect((incomplete as Error).message).toContain('finishReason: unrecognised');
    expect((blockedError as Error).message).toBe('Gemini blocked the prompt (unrecognised)');
    expect(isExtractionContentFailure(blockedError)).toBe(true);
  });

  it('keeps a reason of 64 characters', async () => {
    const reason = 'S'.repeat(64);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(answer(reason, [{ text: COMPLETE_JSON }])),
    );

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toThrow(
      `(finishReason: ${reason})`,
    );
  });

  it.each([
    ['a thought part, whatever its text is', { thought: true, text: { not: 'text' } }],
    ['text: null', { text: null }],
  ])('skips %s', async (_case, part) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer('STOP', [part, { text: COMPLETE_JSON }]))
      .mockResolvedValueOnce(answer('STOP', [part]));
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).resolves.toEqual({
      participantIds: ['x'],
      tags: ['other'],
    });
    // On its own, it's an empty answer, not one with the wrong shape.
    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toMatchObject({
      status: 422,
      message: 'Gemini returned no text content',
    });
  });

  it.each([400, 401, 403, 404])('does not retry or count an HTTP %i', async (status) => {
    const fetchMock = vi.fn(async () => new Response('{"error":{}}', { status }));
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

    expect(error).toMatchObject({ name: 'HttpError', status });
    expect(isExtractionContentFailure(error)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('uses all 4 prompts when the answer is unusable after three blocks', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(blocked)
      .mockResolvedValueOnce(blocked)
      .mockResolvedValueOnce(blocked)
      .mockResolvedValue(answer('STOP', [{ text: 'not JSON' }]));
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toBeInstanceOf(
      UnusableAnswerError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  describe('when reading the response body fails', () => {
    /** The error after all HTTP retries, without waiting for them. */
    const failWith = async (fetchMock: ReturnType<typeof vi.fn>): Promise<unknown> => {
      vi.stubGlobal('fetch', fetchMock);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.useFakeTimers();
      try {
        const result = extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);
        await vi.runAllTimersAsync();
        // The retry messages are logged, so they can't quote the answer either.
        expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET');
        return await result;
      } finally {
        vi.useRealTimers();
        warn.mockRestore();
      }
    };

    // A real Response, so this uses the real JSON error.
    it.each([
      ['SECRET answer'],
      [''],
    ])('counts invalid JSON (%j) as unusable after 9 requests', async (body) => {
      const fetchMock = vi.fn(async () => new Response(body));
      const error = await failWith(fetchMock);

      expect(error).toBeInstanceOf(UnusableAnswerError);
      expect((error as Error).message).toBe("Gemini's response is not valid JSON");
      expect(isExtractionContentFailure(error)).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(9);
    });

    it('keeps a network error as a transport error', async () => {
      const terminated = new TypeError('terminated');
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.reject(terminated),
      });

      const error = await failWith(fetchMock);

      expect(error).toBe(terminated);
      expect(isExtractionContentFailure(error)).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(9);
    });
  });

  describe('with a request budget (#356)', () => {
    it('counts each rung of the block ladder and stops at the limit', async () => {
      const fetchMock = vi.fn().mockResolvedValue(blocked);
      vi.stubGlobal('fetch', fetchMock);
      const budget = new GeminiCallBudget(3);

      const error = await extractStreamMetadata(video, 'pekora', roster, {
        ...opts,
        budget,
      }).catch((e) => e);

      expect(error).toBeInstanceOf(GeminiCallBudgetExceededError);
      expect(isExtractionContentFailure(error)).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(budget.used).toBe(3);
    });

    it('counts HTTP retries, and does not retry once the limit is reached', async () => {
      const fetchMock = vi.fn(async () => new Response('busy', { status: 503 }));
      vi.stubGlobal('fetch', fetchMock);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.useFakeTimers();
      try {
        const budget = new GeminiCallBudget(2);
        const result = extractStreamMetadata(video, 'pekora', roster, { ...opts, budget }).catch(
          (e) => e,
        );
        await vi.runAllTimersAsync();

        expect(await result).toBeInstanceOf(GeminiCallBudgetExceededError);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        // Two failed tries, then the spent budget ends it with no further wait.
        expect(warn).toHaveBeenCalledTimes(2);
        expect(budget.used).toBe(2);
      } finally {
        vi.useRealTimers();
        warn.mockRestore();
      }
    });

    it('is shared, so parallel extractions together never pass the limit', async () => {
      const fetchMock = vi.fn().mockResolvedValue(blocked);
      vi.stubGlobal('fetch', fetchMock);
      const budget = new GeminiCallBudget(5);

      const results = await Promise.all(
        [1, 2, 3].map(() =>
          extractStreamMetadata(video, 'pekora', roster, { ...opts, budget }).catch((e) => e),
        ),
      );

      expect(fetchMock).toHaveBeenCalledTimes(5);
      expect(budget.used).toBe(5);
      expect(results.every((e) => e instanceof GeminiCallBudgetExceededError)).toBe(true);
    });

    it('leaves a call within the limit alone', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(valid));
      const budget = new GeminiCallBudget(1);

      await expect(
        extractStreamMetadata(video, 'pekora', roster, { ...opts, budget }),
      ).resolves.toEqual({ participantIds: ['x'], tags: ['other'] });
      expect(budget.used).toBe(1);
    });

    it('sends nothing with a limit of 0, and rejects a limit that is not a whole number', async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      await expect(
        extractStreamMetadata(video, 'pekora', roster, {
          ...opts,
          budget: new GeminiCallBudget(0),
        }),
      ).rejects.toBeInstanceOf(GeminiCallBudgetExceededError);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(() => new GeminiCallBudget(-1)).toThrow(RangeError);
      expect(() => new GeminiCallBudget(1.5)).toThrow(RangeError);
    });
  });

  it('does not blame the answer for an error in the music checks', async () => {
    const bug = new TypeError('our own bug');
    const guards = vi.spyOn(music, 'applyMusicCategoryGuards').mockImplementation(() => {
      throw bug;
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(valid));

    try {
      await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toBe(bug);
      expect(isExtractionContentFailure(bug)).toBe(false);
    } finally {
      guards.mockRestore();
    }
  });

  // Every blocking reason, so that dropping one from the set fails a test.
  describe.each([
    'PROHIBITED_CONTENT',
    'SAFETY',
    'RECITATION',
    'OTHER',
    'BLOCKLIST',
    'SPII',
  ])('when an answer is blocked with %s', (finishReason) => {
    it.each([
      ['no text', []],
      ['usable text', [{ text: COMPLETE_JSON }]],
    ])('uses all 4 prompt attempts, then a 422, with %s', async (_case, parts) => {
      const fetchMock = vi.fn().mockResolvedValue(answer(finishReason, parts));
      vi.stubGlobal('fetch', fetchMock);

      const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

      expect((error as Error).message).toContain(`finishReason: ${finishReason}`);
      expect(isExtractionContentFailure(error)).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });
  });

  describe('spaces around values', () => {
    /** What would be saved for this answer. */
    const saved = async (
      details: { title: string; durationMin: number },
      reply: { participantIds: string[]; tags: string[] },
    ) => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(answer('STOP', [{ text: JSON.stringify(reply) }])),
      );
      const source = {
        id: 'vid1',
        description: '',
        channelId: 'UC-host',
        channelTitle: 'Pekora Ch.',
        startedAt: '2026-06-01T10:00:00Z',
        ...details,
      };
      const meta = await extractStreamMetadata(source, 'pekora', roster, opts);
      const stream = streamIngestSchema.parse(
        buildStreamCandidate(source, 'pekora', meta, new Set(roster.keys())),
      );
      return { meta, stream };
    };

    it('are removed, so a padded talent is saved; unknown IDs are still dropped', async () => {
      const { meta, stream } = await saved(
        { title: 'Stream', durationMin: 95 },
        { participantIds: ['pekora', ' botan ', ' unknown '], tags: [' game', 'Minecraft '] },
      );

      expect(meta).toEqual({
        participantIds: ['pekora', 'botan', 'unknown'],
        tags: ['game', 'Minecraft'],
      });
      expect(stream.kind).toBe('collab');
      expect(stream.participantIds).toEqual(['pekora', 'botan']);
      expect(stream.tags).toEqual(['game', 'Minecraft']);
    });

    // The music checks compare exact strings, so a padded tag used to get past them
    // and was only trimmed when it was saved.
    it.each([
      ['a long video', { title: 'Stream', durationMin: 95 }, ['cover '], ['other']],
      ['a song fragment', { title: 'サビだけ', durationMin: 1 }, [' cover'], ['other']],
      [
        'a padded category beside it',
        { title: 'Stream', durationMin: 95 },
        ['cover', ' game'],
        ['game'],
      ],
      ['a short video', { title: 'Stream', durationMin: 3 }, [' cover'], ['cover']],
    ])('are removed before the music checks: %s', async (_case, details, tags, expected) => {
      const { stream } = await saved(details, { participantIds: ['pekora'], tags });

      expect(stream.tags).toEqual(expected);
    });
  });

  it.each([
    ['no candidates', {}],
    ['an empty candidate list', { candidates: [] }],
    ['MAX_TOKENS and no text', { candidates: [{ finishReason: 'MAX_TOKENS' }] }],
  ])('keeps treating %s as an empty response (422, one request)', async (_case, payload) => {
    const fetchMock = vi.fn().mockResolvedValue(geminiOk(payload));
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

    expect((error as Error).message).toContain('no text content');
    expect(isExtractionContentFailure(error)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('propagates a transport error without a title-only fallback', async () => {
    // A hard-cap 429 (no retryDelay) is non-retryable: it surfaces straight away
    // and must NOT trigger the content-block fallback, so the caller's quota abort
    // still fires.
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      text: async () => '',
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toThrow(
      /Gemini HTTP 429/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('tags a hard-cap 429 with WHY it happened, from the full body (#276)', async () => {
    // The depleted-credits sentence sits past the 200 chars the error message
    // keeps, so classifying it has to happen where the whole body is in hand.
    const body = `{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","padding":"${'x'.repeat(250)}","message":"Your prepayment credits are depleted. Please go to AI Studio to manage your project and billing."}}`;
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      text: async () => body,
    });
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).hardCapReason).toBe('billing-depleted');
    // Behaviour is unchanged: still a hard cap, still not retried.
    expect((error as HttpError).retryAfterMs).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('takes a 402 as depleted credits, and does not retry it (#645)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 402,
      statusText: 'Payment Required',
      text: async () => '{"error":{"code":402,"message":"Your prepayment credits are depleted."}}',
    });
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractStreamMetadata(video, 'pekora', roster, opts).catch((e) => e);

    expect(hardCapReasonOf(error)).toBe('billing-depleted');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('leaves a transient throttle unclassified — it is not a hard cap', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        text: async () => '{"error":{"details":[{"retryDelay":"0.001s"}]}}',
      })
      .mockResolvedValueOnce(valid);
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).resolves.toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
