import { afterEach, describe, expect, it, vi } from 'vitest';

import { STREAM_CATEGORIES } from '@/domain/tag/tags';

import { buildExtractionPrompt, extractStreamMetadata, parseExtractedMetadata } from './extract';
import { HttpError } from './retry';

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

  // #336. These only check that the prompt says this, not what Gemini does with it.
  describe('the rule for lists of profile links (#336)', () => {
    const text = prompt.replace(/\s+/g, ' ');

    it("covers only standard lists for the host's generation-mates or unit", () => {
      expect(text).toContain(
        "a standard list of profile/social links for the host's generation-mates (or unit)",
      );
      expect(text).toContain('not, by itself, evidence that someone took part');
      expect(text).toContain('This rule covers ONLY such lists');
    });

    it('counts any sign of taking part, and says that its examples are only examples', () => {
      expect(text).toContain('never outweighs a sign that someone took part');
      expect(text).toContain('in any language and anywhere in the title or description');
      expect(text).toContain('Examples, NOT a complete list:');
      for (const example of [
        'a nickname',
        'a unit name used for who is taking part',
        'guest, collab or "with"',
        'a POV/視点 heading',
        'a cast or singer credit',
        'an @mention',
        'wording for the group or the number of people',
      ]) {
        expect(text).toContain(example);
      }
      expect(text).toContain('The song-source rule above still applies.');
    });

    it('includes the people in a participant list, and in an unclear one', () => {
      expect(text).toContain(
        "A list presented as this video's guests, members or POVs IS evidence for the people in it.",
      );
      expect(text).toContain(
        "If it is unclear whether a list is standard text or this video's participants, INCLUDE the people in it.",
      );
    });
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
  const video = { title: '【Karaoke】singing', description: DESCRIPTION, durationMin: 5 };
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
      candidates: [{ content: { parts: [{ text: '{"participantIds":["x"],"tags":["cover"]}' }] } }],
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
      candidates: [{ content: { parts: [{ text: '{"participantIds":["x"],"tags":["cover"]}' }] } }],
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
