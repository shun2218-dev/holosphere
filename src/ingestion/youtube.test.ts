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
const alternateLink = (channel: string) =>
  `<link rel="alternate" href="https://www.youtube.com/channel/${channel}"/>`;
const feedXml = (...parts: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">${parts.join('\n')}</feed>\n`;
const header = `${selfLink(FEED_CHANNEL)}<id>yt:channel:${FEED_CHANNEL}</id><yt:channelId>${FEED_CHANNEL}</yt:channelId><title>Name</title>${authorXml(FEED_CHANNEL)}`;
const goodFeed = feedXml(header, entryXml('v1'), entryXml('v2'));

// Laid out like six real feeds read in November 2026. The header's own ids have no UC.
const realisticEntry = (id: string, channel = FEED_CHANNEL) => ` <entry>
  <id>yt:video:${id}</id>
  <yt:videoId>${id}</yt:videoId>
  <yt:channelId>${channel}</yt:channelId>
  <title>Made-up stream ${id}</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=${id}"/>
  <author>
   <name>Made-up channel</name>
   <uri>https://www.youtube.com/channel/${channel}</uri>
  </author>
  <published>2026-01-02T03:04:05+00:00</published>
  <updated>2026-01-02T04:05:06+00:00</updated>
  <media:group>
   <media:title>Made-up stream ${id}</media:title>
   <media:content url="https://www.youtube.com/v/${id}?version=3" type="application/x-shockwave-flash" width="640" height="390"/>
   <media:thumbnail url="https://i2.ytimg.com/vi/${id}/hqdefault.jpg" width="480" height="360"/>
   <media:description>Guest: https://www.youtube.com/channel/${OTHER_CHANNEL}
&lt;entry&gt; &amp; more</media:description>
   <media:community>
    <media:starRating count="84" average="5.00" min="1" max="5"/>
    <media:statistics views="0"/>
   </media:community>
  </media:group>
 </entry>`;
const realisticFeed = (...entries: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 ${selfLink(FEED_CHANNEL)}
 <id>yt:channel:${FEED_CHANNEL.slice(2)}</id>
 <yt:channelId>${FEED_CHANNEL.slice(2)}</yt:channelId>
 <title>Made-up channel</title>
 ${alternateLink(FEED_CHANNEL)}
 <author>
  <name>Made-up channel</name>
  <uri>https://www.youtube.com/channel/${FEED_CHANNEL}</uri>
 </author>
 <published>2020-01-02T03:04:05+00:00</published>
${entries.join('\n')}
</feed>
`;

describe('parseChannelFeed (#325)', () => {
  it('returns the ids in feed order', () => {
    expect(parseChannelFeed(goodFeed, FEED_CHANNEL)).toEqual(['v1', 'v2']);
  });

  it('reads a feed laid out like the real ones, but only for its own channel', () => {
    const xml = realisticFeed(
      realisticEntry('v2'),
      realisticEntry('v3', OTHER_CHANNEL),
      realisticEntry('v1'),
    );
    expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual(['v2', 'v3', 'v1']);
    expect(parseChannelFeed(realisticFeed(), FEED_CHANNEL)).toEqual([]);
    expect(() => parseChannelFeed(xml, OTHER_CHANNEL)).toThrow(/not for channel/);
  });

  // Each of these fields is enough to say whose feed it is, even with no entries.
  const idFields: [string, (channel: string) => string][] = [
    ['channel id', (channel) => `<yt:channelId>${channel}</yt:channelId>`],
    ['channel id without UC', (channel) => `<yt:channelId>${channel.slice(2)}</yt:channelId>`],
    ['feed id', (channel) => `<id>yt:channel:${channel}</id>`],
    ['feed id without UC', (channel) => `<id>yt:channel:${channel.slice(2)}</id>`],
    ['author link', authorXml],
    ['alternate link', alternateLink],
    ['alternate link in single quotes', (channel) => alternateLink(channel).replaceAll('"', "'")],
  ];
  const self = selfLink(FEED_CHANNEL);

  it.each(idFields)('lets the %s decide, not the self link or the entries', (_, field) => {
    const other = field(OTHER_CHANNEL);
    for (const xml of [
      feedXml(self, other),
      feedXml(other, self),
      feedXml(self, other, entryXml('v1')),
    ]) {
      expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/not for channel/);
    }
    const own = feedXml(
      selfLink(OTHER_CHANNEL),
      field(FEED_CHANNEL),
      entryXml('v1', OTHER_CHANNEL),
    );
    expect(parseChannelFeed(own, FEED_CHANNEL)).toEqual(['v1']);
    expect(parseChannelFeed(feedXml(field(FEED_CHANNEL)), FEED_CHANNEL)).toEqual([]);
  });

  it("rejects another channel's empty feed whose self link repeats the request", () => {
    const xml = feedXml(
      self,
      `<id>yt:channel:${OTHER_CHANNEL}</id><yt:channelId>${OTHER_CHANNEL}</yt:channelId>`,
      alternateLink(OTHER_CHANNEL),
      authorXml(OTHER_CHANNEL),
    );
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/not for channel/);
  });

  it('rejects a header whose ids disagree', () => {
    const xml = feedXml(self, authorXml(FEED_CHANNEL), alternateLink(OTHER_CHANNEL));
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/not for channel/);
  });

  // Anyone can choose their own title and name, so these never say whose feed it is.
  it.each([
    ['an id', (channel: string) => channel],
    ['an id without UC', (channel: string) => channel.slice(2)],
    ['a channel URL', (channel: string) => `https://www.youtube.com/channel/${channel}`],
    ['a feed id', (channel: string) => `yt:channel:${channel}`],
  ])('ignores a title and an author name that look like %s', (_, text) => {
    const named = (channel: string) =>
      `<title>${text(channel)}</title><author><name>${text(channel)}</name><uri></uri></author>`;
    const id = (channel: string) => `<yt:channelId>${channel}</yt:channelId>`;

    const own = feedXml(named(OTHER_CHANNEL), id(FEED_CHANNEL));
    expect(parseChannelFeed(own, FEED_CHANNEL)).toEqual([]);
    expect(parseChannelFeed(feedXml(self, named(OTHER_CHANNEL)), FEED_CHANNEL)).toEqual([]);
    for (const xml of [
      feedXml(named(FEED_CHANNEL), id(OTHER_CHANNEL)),
      feedXml(named(FEED_CHANNEL), entryXml('v1', OTHER_CHANNEL)),
      feedXml(named(FEED_CHANNEL)),
    ]) {
      expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/not for channel/);
    }
  });

  it('ignores empty ids, and then uses the entries, or the self link if there are none', () => {
    const empty =
      '<id>yt:channel:</id><yt:channelId> </yt:channelId><author><uri></uri></author>' +
      '<link rel="alternate" href="https://www.youtube.com/channel/"/>';
    expect(parseChannelFeed(feedXml(self, empty), FEED_CHANNEL)).toEqual([]);
    expect(parseChannelFeed(feedXml(empty, entryXml('v1')), FEED_CHANNEL)).toEqual(['v1']);
    for (const xml of [
      feedXml(empty),
      feedXml(selfLink(OTHER_CHANNEL), empty),
      feedXml(self, empty, entryXml('v1', OTHER_CHANNEL)),
      feedXml(self, empty, entryXml('v1'), entryXml('v2', OTHER_CHANNEL)),
    ]) {
      expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/not for channel/);
    }
  });

  // No timer can stop a slow regex. Links, entries and closing tags first used to take
  // seconds. The sizes keep those three well over the limit if they get slow again, and
  // a slow machine still has plenty of time, because they now take milliseconds.
  const fill = (text: string, size = 400_000) => text.repeat(Math.ceil(size / text.length));
  const id = `<yt:channelId>${FEED_CHANNEL}</yt:channelId>`;
  it.each([
    ['unclosed links', feedXml(id, fill('<link ')), true],
    ['a link with no end and many hrefs', feedXml(self, '<link ', fill('href="/channel/" ')), true],
    ['unclosed entries', feedXml(id, fill('<entry>', 1_500_000)), false],
    [
      'closing tags before opening tags',
      // The same number of each, so comparing the counts wouldn't be enough.
      feedXml(id, '</entry>'.repeat(250_000), '<entry>'.repeat(250_000)),
      false,
    ],
    ['unclosed closing tags', feedXml(id, '<entry>', fill('</entry ')), false],
    ['unclosed video ids', feedXml(id, '<entry>', fill('<yt:videoId>'), '</entry>'), false],
    ['unclosed channel ids', feedXml(self, fill('<yt:channelId> ')), true],
    ['a long gap in the last tag', `${feedXml(id).trimEnd().slice(0, -1)}${fill(' ')}`, false],
  ])('is quick with 400 KB or more of %s', (_, xml, accepted) => {
    const start = performance.now();
    if (accepted) expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([]);
    else expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
    expect(performance.now() - start).toBeLessThan(2_000);
  });

  it('is quick with thousands of entries', () => {
    const ids = Array.from({ length: 5_000 }, (_, i) => `v${i}`);
    const xml = feedXml(header, ...ids.map((videoId) => entryXml(videoId)));
    const start = performance.now();
    expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual(ids);
    expect(performance.now() - start).toBeLessThan(2_000);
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
    [
      'only a self link with more parameters',
      feedXml(selfLink(FEED_CHANNEL).replace('?', '?a=b&amp;')),
    ],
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
    ['a last entry that never ends', feedXml(header, entryXml('v1'), '<entry>')],
    ['an entry inside another', feedXml(header, '<entry>', entryXml('v1'), '</entry>')],
    ['an entry that closes itself', feedXml(header, entryXml('v1'), '<entry/>')],
    ['an entry tag with no end', feedXml(header, entryXml('v1'), '<entry ')],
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

  // An unread body can keep its connection open.
  it.each([
    ['works', async () => {}],
    ['fails', async () => Promise.reject(new Error('cancel failed'))],
    ['never finishes', never],
    [
      'throws',
      () => {
        throw new Error('cancel threw');
      },
    ],
  ])('cancels the body of each HTTP error, and carries on if that %s', async (_, respond) => {
    const cancel = vi.fn(respond);
    const failed = { ...httpError(404), body: { cancel } };
    const fetchMock = vi.fn().mockResolvedValueOnce(failed).mockResolvedValue(ok());
    expect(await read(fetchMock)).toMatchObject({ ids: ['v1', 'v2'], tries: 2, timers: 0 });
    expect(cancel).toHaveBeenCalledTimes(1);

    const result = await read(vi.fn().mockResolvedValue(failed));
    expect(result).toMatchObject({ tries: 3, timers: 0, error: expect.stringContaining('404') });
    expect(result.ms).toBeLessThan(2_500);
    expect(cancel).toHaveBeenCalledTimes(4);
  });

  it('cancels the body of an HTTP error that it does not retry', async () => {
    const cancel = vi.fn(async () => {});
    const failed = { ...httpError(403), body: { cancel } };
    expect(await read(vi.fn().mockResolvedValue(failed))).toMatchObject({ tries: 1 });
    expect(cancel).toHaveBeenCalledTimes(1);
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
