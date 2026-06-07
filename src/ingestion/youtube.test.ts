import { describe, expect, it } from 'vitest';

import { channelRssUrl, isoDurationToMinutes, parseRssVideoIds } from './youtube';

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
    expect(channelRssUrl('UC123')).toBe('https://www.youtube.com/feeds/videos.xml?channel_id=UC123');
  });
});

describe('isoDurationToMinutes', () => {
  it.each([
    ['PT1H30M5S', 90],
    ['PT1H30M40S', 91],
    ['PT60M', 60],
    ['PT45S', 1],
    [undefined, 0],
    ['garbage', 0],
  ])('%s -> %i min', (iso, expected) => {
    expect(isoDurationToMinutes(iso as string | undefined)).toBe(expected);
  });
});
