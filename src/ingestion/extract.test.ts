import { afterEach, describe, expect, it, vi } from 'vitest';

import { STREAM_CATEGORIES } from '@/domain/tags';

import { buildExtractionPrompt, extractStreamMetadata, parseExtractedMetadata } from './extract';

const roster = new Map([
  ['pekora', 'Usada Pekora'],
  ['botan', 'Shishiro Botan'],
]);

describe('buildExtractionPrompt', () => {
  const prompt = buildExtractionPrompt(
    { title: '【Minecraft】building', description: 'collab with botan' },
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

  it('caps an over-long description', () => {
    const long = buildExtractionPrompt(
      { title: 't', description: 'x'.repeat(10_000) },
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
    expect(parseExtractedMetadata('{"participantIds":["pekora",1,null],"tags":[]}')).toEqual({
      participantIds: ['pekora'],
      tags: [],
    });
  });

  it('throws on a non-object payload', () => {
    expect(() => parseExtractedMetadata('"nope"')).toThrow(/did not return a JSON object/);
  });
});

describe('extractStreamMetadata (title-only fallback on content block)', () => {
  // Distinctive marker only present when the description is sent — lets us assert
  // the fallback retry actually stripped it.
  const DESCRIPTION = 'PROHIBITED_BOILERPLATE_MARKER';
  const video = { title: '【Karaoke】singing', description: DESCRIPTION };
  const opts = { apiKey: 'test-key' };

  const geminiOk = (payload: unknown) => ({ ok: true, json: async () => payload });
  const blocked = geminiOk({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } });
  const valid = geminiOk({
    candidates: [{ content: { parts: [{ text: '{"participantIds":["x"],"tags":["other"]}' }] } }],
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

  it('throws when the title-only retry is also blocked', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(blocked).mockResolvedValueOnce(blocked);
    vi.stubGlobal('fetch', fetchMock);

    await expect(extractStreamMetadata(video, 'pekora', roster, opts)).rejects.toThrow(
      /Gemini blocked the prompt/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
});
