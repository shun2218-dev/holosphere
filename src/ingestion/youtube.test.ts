import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  channelRssUrl,
  fetchChannelStats,
  fetchVideoStats,
  isoDurationToMinutes,
  listPlaylistVideoIds,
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
