import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  channelRssUrl,
  fetchChannelRssVideoIds,
  fetchChannelStats,
  fetchVideoDetails,
  fetchVideoStats,
  isoDurationToMinutes,
  listPlaylistVideoIds,
  parseChannelFeed,
  parseRssVideoIds,
} from './youtube';

describe('parseRssVideoIds', () => {
  const feed = `<?xml version="1.0"?>
    <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
      <entry><yt:videoId>aaa111</yt:videoId></entry>
      <entry><yt:videoId>bbb222</yt:videoId></entry>
      <entry><yt:videoId>aaa111</yt:videoId></entry>
    </feed>`;

  it('extracts ids in feed order', () => {
    expect(parseRssVideoIds(feed)).toEqual(['aaa111', 'bbb222']);
  });

  it('de-duplicates repeated ids', () => {
    expect(parseRssVideoIds(feed)).toHaveLength(2);
  });

  it('returns [] when there are no entries', () => {
    expect(parseRssVideoIds('<feed></feed>')).toEqual([]);
  });
});

// The shape follows Google's push notification example and the fields that public
// parsers read. These are made up, not copies of real feeds (#325).
const FEED_CHANNEL = 'UCabcdefghijklmnopqrst-_';
const OTHER_CHANNEL = 'UCzzzzzzzzzzzzzzzzzzzzzz';
const entryXml = (id: string, channel = FEED_CHANNEL, text = '') =>
  `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><yt:channelId>${channel}</yt:channelId><title>${text}</title></entry>`;
const selfLink = (channel: string) =>
  `<link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=${channel}"/>`;
const authorXml = (channel: string) =>
  `<author><name>Name</name><uri>https://www.youtube.com/channel/${channel}</uri></author>`;
const feedXml = (...parts: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">${parts.join('\n')}</feed>\n`;
const header = `${selfLink(FEED_CHANNEL)}<id>yt:channel:${FEED_CHANNEL}</id><yt:channelId>${FEED_CHANNEL}</yt:channelId><title>Name</title>${authorXml(FEED_CHANNEL)}`;
const goodFeed = feedXml(header, entryXml('v1'), entryXml('v2'));

describe('parseChannelFeed (#325)', () => {
  it('returns the ids in feed order', () => {
    expect(parseChannelFeed(goodFeed, FEED_CHANNEL)).toEqual(['v1', 'v2']);
  });

  // None of these differences mean that videos are missing.
  it.each([
    [
      'ids without the UC prefix',
      feedXml(
        `<id>yt:channel:${FEED_CHANNEL.slice(2)}</id><yt:channelId>${FEED_CHANNEL.slice(2)}</yt:channelId>`,
        entryXml('v1', OTHER_CHANNEL),
      ),
    ],
    [
      'an empty channel id, with the id in the author link',
      feedXml(
        '<yt:channelId></yt:channelId>',
        authorXml(FEED_CHANNEL),
        entryXml('v1', OTHER_CHANNEL),
      ),
    ],
    ['only a self link before its entries', feedXml(selfLink(FEED_CHANNEL), entryXml('v1'))],
    ['an entry from another channel (a collab)', feedXml(header, entryXml('v1', OTHER_CHANNEL))],
    [
      'a comment, no declaration, and single quotes',
      `<!-- x -->\n<feed xmlns='a'>${header}${entryXml('v1')}</feed >\n<!-- y -->`,
    ],
    ['its header after the entries', feedXml(entryXml('v1'), header)],
    [
      'escaped tags in a title',
      feedXml(header, entryXml('v1', FEED_CHANNEL, '&lt;/feed&gt; &lt;entry&gt;')),
    ],
  ])('accepts a feed with %s', (_, xml) => {
    expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual(['v1']);
  });

  it.each([
    ['a full header', feedXml(header)],
    ['only a self link', feedXml(selfLink(FEED_CHANNEL))],
  ])('accepts a feed for the channel with no videos and %s', (_, xml) => {
    expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([]);
  });

  const secondEntry = goodFeed.indexOf('<entry>', goodFeed.indexOf('</entry>'));
  it.each([
    ['nothing', ''],
    ['an error or consent page', `<!DOCTYPE html><html><body>${FEED_CHANNEL}</body></html>`],
    ['a page with a feed inside', `<html>${goodFeed}</html>`],
    ['a page in front of a feed', `<p>Error</p>${goodFeed}`],
    ['JSON', '{"error":"x"}'],
    ['an RSS 2.0 feed', `<rss><channel>${header}</channel></rss>`],
    ['a feed cut off after its header', goodFeed.slice(0, goodFeed.indexOf('<entry>'))],
    ['a feed cut off between entries', goodFeed.slice(0, secondEntry)],
    ['a feed cut off inside an entry', goodFeed.slice(0, secondEntry + 30)],
    ['a feed cut off in its last tag', goodFeed.trimEnd().slice(0, -1)],
    ['a feed followed by a page', `${goodFeed}<html></html>`],
    ['an entry that never ends', feedXml(header, '<entry>', entryXml('v1'))],
    ['an entry without a video id', feedXml(header, entryXml('v1'), '<entry><id>x</id></entry>')],
    [
      'an entry with an empty video id',
      feedXml(header, '<entry><yt:videoId></yt:videoId></entry>'),
    ],
    ['no channel', feedXml('<title>Name</title>')],
    [
      "another channel's feed that mentions this one in a title",
      feedXml(
        header.replaceAll(FEED_CHANNEL, OTHER_CHANNEL),
        entryXml('v1', OTHER_CHANNEL, `https://www.youtube.com/channel/${FEED_CHANNEL}`),
      ),
    ],
    [
      "another channel's feed with one shared video, and a self link for this one",
      feedXml(
        selfLink(FEED_CHANNEL),
        authorXml(OTHER_CHANNEL),
        entryXml('v1'),
        entryXml('v2', OTHER_CHANNEL),
      ),
    ],
    ["another channel's empty feed", feedXml(header.replaceAll(FEED_CHANNEL, OTHER_CHANNEL))],
  ])('rejects %s', (_, xml) => {
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });
});

describe('fetchChannelRssVideoIds (#325)', () => {
  const never = () => new Promise<never>(() => {});
  const ok = (text = goodFeed) => ({ ok: true, text: async () => text });
  const httpError = (status: number) => ({ ok: false, status, statusText: 'x' });

  /** Run it to the end, and say how long it took and what it left behind. */
  async function read(fetchMock: ReturnType<typeof vi.fn>) {
    vi.stubGlobal('fetch', fetchMock);
    const start = Date.now();
    let ms = -1;
    let timers = -1;
    const settled = fetchChannelRssVideoIds(FEED_CHANNEL)
      .then(
        (ids) => ({ ids, error: undefined }),
        (error: Error) => ({ ids: undefined, error: error.message }),
      )
      .finally(() => {
        ms = Date.now() - start;
        timers = vi.getTimerCount();
      });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ms).toBeGreaterThanOrEqual(0); // It finished.
    return { ...(await settled), ms, timers, tries: fetchMock.mock.calls.length };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads a good feed once', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok());
    expect(await read(fetchMock)).toMatchObject({ ids: ['v1', 'v2'], tries: 1, timers: 0 });
    expect(fetchMock.mock.calls[0][0]).toBe(channelRssUrl(FEED_CHANNEL));
  });

  // Active channels are reported to get 404s now and then.
  it.each([
    ['a 404', async () => httpError(404)],
    ['a 500', async () => httpError(500)],
    ['a network error', async () => Promise.reject(new Error('network down'))],
    ['a broken feed', async () => ok('<html></html>')],
    ['no response', never],
    ['a body that never finishes', async () => ({ ok: true, text: never })],
  ])('recovers when one try gets %s', async (_, respond) => {
    const fetchMock = vi.fn().mockImplementationOnce(respond).mockResolvedValue(ok());
    expect(await read(fetchMock)).toMatchObject({ ids: ['v1', 'v2'], tries: 2, timers: 0 });
  });

  it.each([
    ['a 404', 3, async () => httpError(404)],
    ['a 503', 3, async () => httpError(503)],
    ['a 403', 1, async () => httpError(403)],
    ['a 429', 1, async () => httpError(429)],
    ['a broken feed', 3, async () => ok('<html></html>')],
  ])('gives up on %s after %i tries', async (_, tries, respond) => {
    const result = await read(vi.fn().mockImplementation(respond));
    expect(result).toMatchObject({ tries, timers: 0, error: expect.any(String) });
    expect(result.ms).toBeLessThan(2_500);
  });

  it.each([
    ['there is no response', never],
    ['the body never finishes', async () => ({ ok: true, text: never })],
  ])('gives up after 15 seconds in total when %s', async (_, respond) => {
    const fetchMock = vi.fn().mockImplementation(respond);
    const result = await read(fetchMock);
    expect(result).toMatchObject({ tries: 3, timers: 0, error: 'gave up after 15000ms' });
    expect(result.ms).toBe(15_000);
    for (const [, init] of fetchMock.mock.calls) expect(init.signal.aborted).toBe(true);
  });
});

describe('channelRssUrl', () => {
  it('builds the channel feed URL', () => {
    expect(channelRssUrl('UC123')).toBe(
      'https://www.youtube.com/feeds/videos.xml?channel_id=UC123',
    );
  });
});

describe('isoDurationToMinutes', () => {
  it.each([
    ['PT1H30M5S', 90],
    ['PT1H30M40S', 91],
    ['PT60M', 60],
    // Sub-minute Shorts floor to 1 instead of rounding down to 0 (and being dropped).
    ['PT45S', 1],
    ['PT30S', 1],
    ['PT26S', 1],
    ['PT15S', 1],
    ['PT1S', 1],
    // A genuine zero (live/upcoming/premiere placeholder, unparseable) stays 0.
    ['P0D', 0],
    ['', 0],
    [undefined, 0],
    ['garbage', 0],
  ])('%s -> %i min', (iso, expected) => {
    expect(isoDurationToMinutes(iso as string | undefined)).toBe(expected);
  });
});

describe('fetchVideoDetails', () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `v${i}`);
  const item = (id: string) => ({
    id,
    snippet: { title: `Title ${id}`, publishedAt: '2026-06-10T11:00:00Z' },
    contentDetails: { duration: 'PT1H' },
  });
  const ok = (found: string[]) => ({ ok: true, json: async () => ({ items: found.map(item) }) });
  // 403 quotaExceeded isn't retried, so these tests don't wait for a backoff.
  const quotaExceeded = () => ({
    ok: false,
    status: 403,
    statusText: 'Forbidden',
    text: async () => 'quotaExceeded',
  });

  function stubFetch(...responses: unknown[]) {
    const fetchMock = vi.fn();
    for (const response of responses) fetchMock.mockResolvedValueOnce(response);
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reports no failures when every video is returned', async () => {
    const fetchMock = stubFetch(ok(['v0', 'v1']));

    const { videos, failedCount } = await fetchVideoDetails(['v0', 'v1'], 'key');

    expect(videos.map((video) => video.id)).toEqual(['v0', 'v1']);
    expect(videos[0]).toMatchObject({ startedAt: '2026-06-10T11:00:00Z', durationMin: 60 });
    expect(failedCount).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['one', ['v0']],
    ['every', []],
  ])('does not count %s missing video as a failure when the call succeeds', async (_, found) => {
    stubFetch(ok(found));

    const result = await fetchVideoDetails(['v0', 'v1'], 'key');

    expect(result.videos.map((video) => video.id)).toEqual(found);
    expect(result.failedCount).toBe(0);
  });

  it('counts every requested video when the only call fails, without retrying a 403', async () => {
    const fetchMock = stubFetch(quotaExceeded());

    expect(await fetchVideoDetails(ids(3), 'key')).toEqual({ videos: [], failedCount: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('counts only the failed batch, and keeps the videos from the others', async () => {
    // 120 ids = batches of 50, 50 and 20. The last one fails, so a fixed 50 would be wrong.
    const all = ids(120);
    const fetchMock = stubFetch(ok(all.slice(0, 50)), ok(all.slice(50, 99)), quotaExceeded());

    const { videos, failedCount } = await fetchVideoDetails(all, 'key');

    expect(videos).toHaveLength(99); // one of the second batch was deleted
    expect(failedCount).toBe(20);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('carries on after a failed batch, and adds up several failures', async () => {
    const all = ids(120);
    stubFetch(quotaExceeded(), ok(all.slice(50, 100)), quotaExceeded());

    const { videos, failedCount } = await fetchVideoDetails(all, 'key');

    expect(videos.map((video) => video.id)).toEqual(all.slice(50, 100));
    expect(failedCount).toBe(70);
  });

  it('counts a batch once, after its retries run out', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);

    const pending = fetchVideoDetails(ids(2), 'key');
    await vi.runAllTimersAsync();

    expect(await pending).toEqual({ videos: [], failedCount: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(5); // the first try + withRetry's 4 retries
  });

  it('does not count a batch that succeeds on a retry', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(ok(['v0']));
    vi.stubGlobal('fetch', fetchMock);

    const pending = fetchVideoDetails(['v0'], 'key');
    await vi.runAllTimersAsync();

    expect((await pending).failedCount).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['429', () => Promise.resolve({ ...quotaExceeded(), status: 429 }), 1],
    ['403', () => Promise.resolve(quotaExceeded()), 1],
    ['500', () => Promise.resolve({ ...quotaExceeded(), status: 500 }), 5],
    ['network error', () => Promise.reject(new Error('network down')), 5],
    ['invalid body', () => Promise.resolve({ ok: true, json: () => Promise.reject('bad') }), 5],
  ])('after a %s, counts the batch as failed', async (_, respond, calls) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation(respond);
    vi.stubGlobal('fetch', fetchMock);

    const pending = fetchVideoDetails(['v0'], 'key');
    await vi.runAllTimersAsync();

    expect((await pending).failedCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  describe('with a time limit (#323)', () => {
    // None of these react to the abort signal, so only the limit itself can end the wait.
    const never = () => new Promise<never>(() => {});

    async function settle(pending: Promise<unknown>, ms: number) {
      const done = vi.fn();
      pending.then(done);
      await vi.advanceTimersByTimeAsync(ms);
      return done;
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    it.each([
      ['fetch never responds', never],
      ['the body never finishes', async () => ({ ok: true, json: never })],
      [
        'the body of an error never finishes',
        async () => ({ ok: false, status: 500, text: never }),
      ],
    ])('counts the batch as failed when %s', async (_, respond) => {
      const fetchMock = vi.fn().mockImplementation(respond);
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoDetails(ids(2), 'key', { timeoutMs: 1000 });
      expect(await settle(pending, 999)).not.toHaveBeenCalled();
      expect(await settle(pending, 1)).toHaveBeenCalledWith({ videos: [], failedCount: 2 });

      // The request is cancelled, it isn't retried, no retry is left waiting, and
      // the log doesn't say that there will be one.
      expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining('[retry]'));
      expect(vi.getTimerCount()).toBe(0);
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
      await vi.runAllTimersAsync();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('covers the waits between retries, and sends nothing after the limit', async () => {
      // Tries at 0 and 0.5-0.75 seconds. The next would be at 1.5-2 seconds.
      const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoDetails(ids(2), 'key', { timeoutMs: 1200 });
      expect(await settle(pending, 1200)).toHaveBeenCalledWith({ videos: [], failedCount: 2 });

      // Straight after the abort, the wait for the next try is already cancelled.
      expect(vi.getTimerCount()).toBe(0);
      await vi.runAllTimersAsync();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('covers a retry that hangs', async () => {
      const fetchMock = vi
        .fn()
        .mockRejectedValueOnce(new Error('network down'))
        .mockImplementation(never);
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoDetails(ids(2), 'key', { timeoutMs: 1000 });
      expect(await settle(pending, 1000)).toHaveBeenCalledWith({ videos: [], failedCount: 2 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('is one limit for every batch, and keeps what was already fetched', async () => {
      const all = ids(120);
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(ok(all.slice(0, 50)))
        .mockImplementation(never);
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoDetails(all, 'key', { timeoutMs: 1000 });
      await vi.advanceTimersByTimeAsync(1000);

      const { videos, failedCount } = await pending;
      expect(videos).toHaveLength(50);
      expect(failedCount).toBe(70);
      expect(fetchMock).toHaveBeenCalledTimes(2); // the third batch is never sent
    });

    it('still allows a retry within the limit, and leaves no timer behind', async () => {
      const fetchMock = vi
        .fn()
        .mockRejectedValueOnce(new Error('network down'))
        .mockResolvedValueOnce(ok(['v0']));
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoDetails(['v0'], 'key', { timeoutMs: 30_000 });
      await vi.advanceTimersByTimeAsync(1000);

      expect(await pending).toMatchObject({ videos: [{ id: 'v0' }], failedCount: 0 });
      expect(vi.getTimerCount()).toBe(0);
    });

    it('changes nothing for callers that do not set one', async () => {
      const fetchMock = vi.fn().mockImplementation(never);
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoDetails(['v0'], 'key');
      expect(await settle(pending, 3_600_000)).not.toHaveBeenCalled();
      expect(fetchMock.mock.calls[0][1]?.signal).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('returns nothing for no ids without calling the API', async () => {
    const fetchMock = stubFetch();

    expect(await fetchVideoDetails([], 'key')).toEqual({ videos: [], failedCount: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchVideoStats', () => {
  const okResponse = (items: unknown) => ({ ok: true, json: async () => ({ items }) });

  afterEach(() => vi.unstubAllGlobals());

  it('parses counts and reconciles by id (a deleted id is omitted, not positional)', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      okResponse([
        { id: 'v1', statistics: { viewCount: '1500', likeCount: '42', commentCount: '7' } },
        // 'v2' was requested but is gone → simply absent from items.
        { id: 'v3', statistics: { viewCount: '0', likeCount: '0', commentCount: '0' } },
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const stats = await fetchVideoStats(['v1', 'v2', 'v3'], 'key');

    expect(stats).toEqual([
      { id: 'v1', viewCount: 1500, likeCount: 42, commentCount: 7 },
      // 0 is a real value and must survive as 0, never collapsed to null.
      { id: 'v3', viewCount: 0, likeCount: 0, commentCount: 0 },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1); // exactly one videos.list call
  });

  it('stores hidden likes / disabled comments as null (never coerced to 0)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        // Uploader hid likes and disabled comments → both fields absent.
        okResponse([{ id: 'v1', statistics: { viewCount: '999' } }]),
      ),
    );

    const [stat] = await fetchVideoStats(['v1'], 'key');

    expect(stat).toEqual({ id: 'v1', viewCount: 999, likeCount: null, commentCount: null });
  });

  it('returns [] for no ids without calling the API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchVideoStats([], 'key')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an over-sized batch (caller must chunk to ≤50)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const tooMany = Array.from({ length: 51 }, (_, i) => `v${i}`);
    await expect(fetchVideoStats(tooMany, 'key')).rejects.toThrow(/exceeds the 50-id batch limit/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('fetchChannelStats', () => {
  const okResponse = (items: unknown) => ({ ok: true, json: async () => ({ items }) });

  afterEach(() => vi.unstubAllGlobals());

  it('parses counts and reconciles by id (a gone channel is omitted, not positional)', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      okResponse([
        {
          id: 'UC1',
          statistics: { viewCount: '5000000', subscriberCount: '120000', videoCount: '850' },
        },
        // 'UC2' was requested but no longer resolves → simply absent from items.
        { id: 'UC3', statistics: { viewCount: '0', subscriberCount: '0', videoCount: '0' } },
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const stats = await fetchChannelStats(['UC1', 'UC2', 'UC3'], 'key');

    expect(stats).toEqual([
      { id: 'UC1', viewCount: 5000000, subscriberCount: 120000, videoCount: 850 },
      // 0 is a real value and must survive as 0, never collapsed to null.
      { id: 'UC3', viewCount: 0, subscriberCount: 0, videoCount: 0 },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1); // exactly one channels.list call
  });

  it('stores a hidden subscriber count as null (never the API’s lying 0)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        // Channel hides subscribers → hiddenSubscriberCount=true, subscriberCount reported as "0".
        okResponse([
          {
            id: 'UC1',
            statistics: {
              viewCount: '999',
              subscriberCount: '0',
              hiddenSubscriberCount: true,
              videoCount: '12',
            },
          },
        ]),
      ),
    );

    const [stat] = await fetchChannelStats(['UC1'], 'key');

    expect(stat).toEqual({ id: 'UC1', viewCount: 999, subscriberCount: null, videoCount: 12 });
  });

  it('stores an absent count as null (never coerced to 0)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(okResponse([{ id: 'UC1', statistics: { viewCount: '42' } }])),
    );

    const [stat] = await fetchChannelStats(['UC1'], 'key');

    expect(stat).toEqual({ id: 'UC1', viewCount: 42, subscriberCount: null, videoCount: null });
  });

  it('returns [] for no ids without calling the API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchChannelStats([], 'key')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an over-sized batch (caller must chunk to ≤50)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const tooMany = Array.from({ length: 51 }, (_, i) => `UC${i}`);
    await expect(fetchChannelStats(tooMany, 'key')).rejects.toThrow(
      /exceeds the 50-id batch limit/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('listPlaylistVideoIds (pagination + early stop)', () => {
  const page = (ids: string[], nextPageToken?: string) => ({
    ok: true,
    json: async () => ({
      items: ids.map((id) => ({ contentDetails: { videoId: id } })),
      nextPageToken,
    }),
  });

  afterEach(() => vi.unstubAllGlobals());

  it('stops paging once stopAfterPage returns true (older pages never fetched)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page(['a1', 'a2'], 'TOKEN2'))
      .mockResolvedValueOnce(page(['b1', 'b2'], 'TOKEN3'));
    vi.stubGlobal('fetch', fetchMock);

    const ids = await listPlaylistVideoIds('PL', 'key', {
      stopAfterPage: () => true,
    });
    expect(ids).toEqual(['a1', 'a2']); // only the first page is kept
    expect(fetchMock).toHaveBeenCalledTimes(1); // and only one page was ever fetched
  });

  it('pages to the end when nothing signals a stop', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page(['a1', 'a2'], 'TOKEN2'))
      .mockResolvedValueOnce(page(['b1', 'b2'])); // no nextPageToken → last page
    vi.stubGlobal('fetch', fetchMock);

    const ids = await listPlaylistVideoIds('PL', 'key', {
      stopAfterPage: () => false,
    });
    expect(ids).toEqual(['a1', 'a2', 'b1', 'b2']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
