import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  channelRssUrl,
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
