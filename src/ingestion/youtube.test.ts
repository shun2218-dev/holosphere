import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpError } from './retry';

import {
  channelRssUrl,
  classifyYouTubeError,
  fetchChannelRssVideoIds,
  fetchChannelStats,
  fetchVideoDetails,
  fetchVideoDetailsBatch,
  fetchVideoStats,
  fetchVideoUploaders,
  isoDurationToMinutes,
  listPlaylistVideoIds,
  parseChannelFeed,
  parseRetryAfter,
  YOUTUBE_MAX_RETRY_AFTER_MS,
  YouTubeApiError,
  YouTubeCallBudget,
  YouTubeCallBudgetExceededError,
  youtubeLimitOf,
} from './youtube';

// The shape follows Google's push notification example and the fields that public
// parsers read. These are made up, not copies of real feeds (#325).
const V1 = 'madeUp-id_1';
const V2 = 'madeUp-id_2';
const V3 = 'madeUp-id_3';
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
// The same XML declaration and root tag as the real feeds.
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
const NAMESPACES =
  'xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom"';
const feedXml = (...parts: string[]) =>
  `${XML_DECLARATION}\n<feed ${NAMESPACES}>${parts.join('\n')}</feed>\n`;
const channelId = (channel: string) => `<yt:channelId>${channel}</yt:channelId>`;
const header = `${selfLink(FEED_CHANNEL)}<id>yt:channel:${FEED_CHANNEL}</id><yt:channelId>${FEED_CHANNEL}</yt:channelId><title>Name</title>${authorXml(FEED_CHANNEL)}`;
const goodFeed = feedXml(header, entryXml(V1), entryXml(V2));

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
const realisticFeed = (...entries: string[]) => `${XML_DECLARATION}
<feed ${NAMESPACES}>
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
    expect(parseChannelFeed(goodFeed, FEED_CHANNEL)).toEqual([V1, V2]);
  });

  it('reads a feed laid out like the real ones, but only for its own channel', () => {
    const xml = realisticFeed(
      realisticEntry(V2),
      realisticEntry(V3, OTHER_CHANNEL),
      realisticEntry(V1),
    );
    expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([V2, V3, V1]);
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
      feedXml(self, other, entryXml(V1)),
    ]) {
      expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/not for channel/);
    }
    const own = feedXml(selfLink(OTHER_CHANNEL), field(FEED_CHANNEL), entryXml(V1, OTHER_CHANNEL));
    expect(parseChannelFeed(own, FEED_CHANNEL)).toEqual([V1]);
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
      feedXml(named(FEED_CHANNEL), entryXml(V1, OTHER_CHANNEL)),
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
    expect(parseChannelFeed(feedXml(empty, entryXml(V1)), FEED_CHANNEL)).toEqual([V1]);
    for (const xml of [
      feedXml(empty),
      feedXml(selfLink(OTHER_CHANNEL), empty),
      feedXml(self, empty, entryXml(V1, OTHER_CHANNEL)),
      feedXml(self, empty, entryXml(V1), entryXml(V2, OTHER_CHANNEL)),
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
    ['unclosed links', feedXml(id, fill('<link ')), false],
    ['a link with no end and many hrefs', feedXml(self, '<link ', fill('href="a" ')), false],
    ['a link with many hrefs', feedXml(self, '<link ', fill('href="a" '), '/>'), false],
    ['spaces in a link', feedXml(id, '<link', fill(' '), '<'), false],
    ['nested tags', feedXml(id, fill('<a>'), fill('</a>')), false],
    ['text with no tags', feedXml(id, `<title>${fill('a > b ')}</title>`), true],
    ['empty elements', feedXml(id, fill('<title></title>')), true],
    ['unclosed entries', feedXml(id, fill('<entry>', 1_500_000)), false],
    [
      'closing tags before opening tags',
      // The same number of each, so comparing the counts wouldn't be enough.
      feedXml(id, '</entry>'.repeat(250_000), '<entry>'.repeat(250_000)),
      false,
    ],
    ['unclosed closing tags', feedXml(id, '<entry>', fill('</entry ')), false],
    ['unclosed video ids', feedXml(id, '<entry>', fill('<yt:videoId>'), '</entry>'), false],
    ['unclosed channel ids', feedXml(self, fill('<yt:channelId> ')), false],
    ['a long gap in the last tag', `${feedXml(id).trimEnd().slice(0, -1)}${fill(' ')}`, false],
  ])('is quick with 400 KB or more of %s', (_, xml, accepted) => {
    const start = performance.now();
    if (accepted) expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([]);
    else expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
    expect(performance.now() - start).toBeLessThan(2_000);
  });

  it('is quick with thousands of entries', () => {
    const ids = Array.from({ length: 5_000 }, (_, i) => `v${i}`.padEnd(11, '-'));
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
        entryXml(V1, OTHER_CHANNEL),
      ),
    ],
    [
      'an empty channel id, with the id in the author link',
      feedXml(
        '<yt:channelId></yt:channelId>',
        authorXml(FEED_CHANNEL),
        entryXml(V1, OTHER_CHANNEL),
      ),
    ],
    ['only a self link before its entries', feedXml(selfLink(FEED_CHANNEL), entryXml(V1))],
    ['an entry from another channel (a collab)', feedXml(header, entryXml(V1, OTHER_CHANNEL))],
    [
      'no declaration, single quotes, another order, and spaces in its tags',
      `\n<feed\n ${NAMESPACES.split(' ').reverse().join('\n ').replaceAll('"', "'").replaceAll('=', ' = ')} >${header}${entryXml(V1)}</feed >\n`,
    ],
    ['its header after the entries', feedXml(entryXml(V1), header)],
    [
      'escaped tags in a title',
      feedXml(header, entryXml(V1, FEED_CHANNEL, '&lt;/feed&gt; &lt;entry&gt;')),
    ],
  ])('accepts a feed with %s', (_, xml) => {
    expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([V1]);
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
    ['an entry that never ends', feedXml(header, '<entry>', entryXml(V1))],
    ['a last entry that never ends', feedXml(header, entryXml(V1), '<entry>')],
    ['an entry inside another', feedXml(header, '<entry>', entryXml(V1), '</entry>')],
    ['an entry that closes itself', feedXml(header, entryXml(V1), '<entry/>')],
    ['an entry tag with no end', feedXml(header, entryXml(V1), '<entry ')],
    ['an entry without a video id', feedXml(header, entryXml(V1), '<entry><id>x</id></entry>')],
    [
      'an entry with an empty video id',
      feedXml(header, '<entry><yt:videoId></yt:videoId></entry>'),
    ],
    ['no channel', feedXml('<title>Name</title>')],
    [
      "another channel's feed that mentions this one in a title",
      feedXml(
        header.replaceAll(FEED_CHANNEL, OTHER_CHANNEL),
        entryXml(V1, OTHER_CHANNEL, `https://www.youtube.com/channel/${FEED_CHANNEL}`),
      ),
    ],
    [
      "another channel's feed with one shared video, and a self link for this one",
      feedXml(
        selfLink(FEED_CHANNEL),
        authorXml(OTHER_CHANNEL),
        entryXml(V1),
        entryXml(V2, OTHER_CHANNEL),
      ),
    ],
    ["another channel's empty feed", feedXml(header.replaceAll(FEED_CHANNEL, OTHER_CHANNEL))],
  ])('rejects %s', (_, xml) => {
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });
});

// Anything the reader doesn't recognise must fail, never pass as fewer videos (#325).
describe('parseChannelFeed only accepts the structure it knows (#325)', () => {
  const link = (attributes: string) => `<link ${attributes}/>`;
  const feedUrl = (channel: string) =>
    `http://www.youtube.com/feeds/videos.xml?channel_id=${channel}`;
  const entryWith = (fields: string) => `<entry>${fields}${channelId(FEED_CHANNEL)}</entry>`;
  const atomEntry = `<atom:entry><atom:id>yt:video:${V2}</atom:id></atom:entry>`;

  it('returns each id once when two entries have the same one', () => {
    const xml = feedXml(header, entryXml(V1), entryXml(V2), entryXml(V1));
    expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([V1, V2]);
  });

  it.each([
    ['tags', '&lt;entry&gt;&lt;/entry&gt; &lt;atom:entry/&gt; &lt;/feed&gt;'],
    ['a video id', `&lt;yt:videoId&gt;${V2}&lt;/yt:videoId&gt; yt:video:${V2}`],
    ['only a video entry id', `yt:video:${V2}`],
    ['a comment, CDATA and a DOCTYPE', '&lt;!-- x --&gt; &lt;![CDATA[x]]&gt; &lt;!DOCTYPE x&gt;'],
    ['a link', `&lt;link rel="alternate" href='https://www.youtube.com/channel/B'/>`],
  ])('accepts titles, names and descriptions that look like %s', (_, text) => {
    const xml = feedXml(
      header.replaceAll('>Name<', `>${text}<`),
      entryXml(V1, FEED_CHANNEL, text).replace(
        '</entry>',
        `<media:group><media:description>${text}</media:description></media:group></entry>`,
      ),
    );
    expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([V1]);
  });

  const good = feedXml(header, entryXml(V1));
  it.each([
    // Video ids outside an entry.
    ['a video id in a comment', feedXml(header, `<!-- <yt:videoId>${V1}</yt:videoId> -->`)],
    ['a video id in the header', feedXml(header, `<yt:videoId>${V1}</yt:videoId>`)],
    [
      'a video id deeper in an entry',
      good.replace('</entry>', `<media:group><yt:videoId>${V2}</yt:videoId></media:group></entry>`),
    ],
    [
      'a video id with another prefix',
      good.replace('</entry>', `<media:videoId>${V2}</media:videoId></entry>`),
    ],
    // Anything that starts with <!, and processing instructions.
    ['a comment', feedXml(header, '<!-- x -->', entryXml(V1))],
    ['a comment before the feed', `<!-- x -->${good}`],
    ['a comment after the feed', `${good}<!-- x -->`],
    ['CDATA', feedXml(header, entryXml(V1, FEED_CHANNEL, '<![CDATA[x]]>'))],
    ['a DOCTYPE', good.replace('<feed', '<!DOCTYPE feed>\n<feed')],
    ['a processing instruction', good.replace('<feed', '<?x y?>\n<feed')],
    // Entries that are damaged or renamed.
    ['only a stray closing entry tag', feedXml(header, '</entry>')],
    ['a stray closing entry tag after an entry', feedXml(header, entryXml(V1), '</entry>')],
    ['one renamed entry', feedXml(header, entryXml(V1), atomEntry)],
    ['only a renamed entry', feedXml(header, atomEntry)],
    ['a stray closing tag of a renamed entry', feedXml(header, entryXml(V1), '</atom:entry>')],
    ['a renamed entry that closes itself', feedXml(header, entryXml(V1), '<atom:entry/>')],
    [
      'a renamed entry in an entry',
      good.replace('</entry>', '<media:entry></media:entry></entry>'),
    ],
    ['a wrapped entry', feedXml(header, `<entries>${entryXml(V1)}</entries>`)],
    ['an entry in the author', good.replace('</author>', `${entryXml(V2)}</author>`)],
    ['an entry with attributes', good.replace('<entry>', '<entry a="b">')],
    ['an entry with a new name', feedXml(header, entryXml(V1), `<item><id>${V2}</id></item>`)],
    [
      "another video's id inside an entry",
      good.replace(
        '</entry>',
        `<media:group><media:id>yt:video:${V2}</media:id></media:group></entry>`,
      ),
    ],
    // Each entry needs exactly one valid id, and its <id> must agree.
    [
      'two video ids in an entry',
      good.replace('<yt:videoId>', `<yt:videoId>${V2}</yt:videoId><yt:videoId>`),
    ],
    [
      'the same video id twice in an entry',
      good.replace('<yt:videoId>', `<yt:videoId>${V1}</yt:videoId><yt:videoId>`),
    ],
    ...['short', `${V1}x`, 'madeUp.id.1', 'madeUp id 1', '&#109;adeUp-id_1'].map(
      (id): [string, string] => [`"${id}" as a video id`, feedXml(header, entryXml(id))],
    ),
    // Its <id> is fine, so only the <yt:videoId> check can reject it.
    [
      'an escaped <yt:videoId>',
      feedXml(header, entryXml(V1).replace(`>${V1}<`, '>&#109;adeUp-id_1<')),
    ],
    ['a tag in a video id', feedXml(header, entryXml(V1).replace(`>${V1}<`, `><b>${V1}</b><`))],
    ['an entry without its <id>', feedXml(header, entryWith(`<yt:videoId>${V1}</yt:videoId>`))],
    [
      'an entry whose <id> is for another video',
      feedXml(header, entryXml(V1).replace(`yt:video:${V1}`, `yt:video:${V2}`)),
    ],
    [
      'an entry with two <id>s',
      feedXml(header, entryXml(V1).replace('<entry>', '<entry><id>other</id>')),
    ],
    // Broken XML.
    ['tags in the wrong order', good.replace('</title></entry>', '</entry></title>')],
    ['a closing tag with an attribute', good.replace('</entry>', '</entry a="b">')],
    ['an attribute without quotes', feedXml(header, '<link rel=self/>')],
    ['a tag that never ends', good.replace('<title>', '<title')],
    ['a closing tag that also closes itself', good.replace('</entry>', '</entry/>')],
    ['two feeds', `${good}${good.replace(/^.*\n/, '')}`],
    ['text before the feed', `Warning ${good}`],
    ['text before a feed with no declaration', `Warning ${good.replace(/^.*\n/, '')}`],
    ['text after a tag that closes itself', feedXml(header, '<title/>Warning', entryXml(V1))],
    ['text after the feed', `${good}Warning`],
    ['text between entries', feedXml(header, entryXml(V1), 'Warning', entryXml(V2))],
    ['text in an entry', good.replace('<entry>', '<entry>Warning')],
    ['very deep tags', good.replace('</entry>', `${'<a>'.repeat(20)}${'</a>'.repeat(20)}</entry>`)],
    // The header.
    ['an unknown header field', feedXml(header, '<x>1</x>')],
    [
      'an author field with another prefix',
      good.replace('</author>', '<yt:uri>x</yt:uri></author>'),
    ],
    ['a feed id that is not a channel', feedXml(header, '<id>tag:example</id>')],
    [
      'an author URL that is not a channel',
      feedXml(header, '<author><uri>https://x/</uri></author>'),
    ],
    ['a feed inside another root', `<a ${NAMESPACES}><feed>${header}</feed></a>`],
    ['a root with a prefix', good.replace('<feed', '<yt:feed').replace('</feed>', '</yt:feed>')],
  ])('rejects %s', (_, xml) => {
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });

  const otherUrl = `https://www.youtube.com/channel/${OTHER_CHANNEL}`;
  it.each([
    ['spaces around =', link(`rel="alternate" href = "${otherUrl}"`)],
    ['new lines around =', link(`rel\n=\n"alternate" href\n=\n"${otherUrl}"`)],
    ['single quotes', link(`rel = 'alternate' href = '${otherUrl}'`)],
    ['href first', link(`href="${otherUrl}" rel="alternate"`)],
    ['other attributes between', link(`type="a" href="${otherUrl}" title=">" rel="alternate"`)],
    ['an opening and a closing tag', `<link rel="alternate" href="${otherUrl}"></link>`],
    ['http', link(`rel="alternate" href="${otherUrl.replace('https', 'http')}"`)],
    ['attributes on the id', `<yt:channelId a = "b">${OTHER_CHANNEL}</yt:channelId>`],
    ['an escaped id', '<yt:channelId>&#85;Cabc</yt:channelId>'],
  ])('never misses a second header id with %s, but accepts its own', (_, field) => {
    const xml = feedXml(channelId(FEED_CHANNEL), field);
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
    if (field.includes(OTHER_CHANNEL)) {
      const own = xml.replace(OTHER_CHANNEL, FEED_CHANNEL);
      expect(parseChannelFeed(own, FEED_CHANNEL)).toEqual([]);
    }
  });

  it.each([
    ['has no rel', `href="https://www.youtube.com/channel/${FEED_CHANNEL}"`],
    ['has an unknown rel', `rel="related" href="https://www.youtube.com/channel/${FEED_CHANNEL}"`],
    ['has no href', 'rel="alternate"'],
    ['is not a channel URL', 'rel="alternate" href="https://www.youtube.com/@name"'],
    ['is on another site', `rel="alternate" href="https://x/channel/${FEED_CHANNEL}"`],
  ])('rejects a header link that %s', (_, attributes) => {
    const xml = feedXml(channelId(FEED_CHANNEL), link(attributes));
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });

  it('rejects a link that repeats an attribute, even if its last value is right', () => {
    const own = `https://www.youtube.com/channel/${FEED_CHANNEL}`;
    const xml = feedXml(link(`rel="alternate" href="${otherUrl}" href="${own}"`));
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });

  it.each([
    ['http', `rel="self" href="${feedUrl(FEED_CHANNEL)}"`],
    ['https', `rel="self" href="${feedUrl(FEED_CHANNEL).replace('http', 'https')}"`],
    ['another order, spaces and quotes', `href = '${feedUrl(FEED_CHANNEL)}' rel = 'self'`],
  ])('accepts a real self link as the last resort: %s', (_, attributes) => {
    expect(parseChannelFeed(feedXml(link(attributes)), FEED_CHANNEL)).toEqual([]);
  });

  it.each([
    ['related', `rel="related" href="?channel_id=${FEED_CHANNEL}"`],
    ['related, with the feed URL', `rel="related" href="${feedUrl(FEED_CHANNEL)}"`],
    ['self, with only the parameter', `rel="self" href="?channel_id=${FEED_CHANNEL}"`],
    [
      'self, on another site',
      `rel="self" href="http://x/feeds/videos.xml?channel_id=${FEED_CHANNEL}"`,
    ],
    [
      'self, with another path',
      `rel="self" href="http://www.youtube.com/x?channel_id=${FEED_CHANNEL}"`,
    ],
    ['self, with another parameter', `rel="self" href="${feedUrl(FEED_CHANNEL)}&amp;a=b"`],
    ['self, for another channel', `rel="self" href="${feedUrl(OTHER_CHANNEL)}"`],
    ['self, in another attribute', `rel="self" title="${feedUrl(FEED_CHANNEL)}" href=""`],
  ])('rejects any other link as the last resort: %s', (_, attributes) => {
    expect(() => parseChannelFeed(feedXml(link(attributes)), FEED_CHANNEL)).toThrow(/feed/);
  });

  it('rejects two self links that disagree', () => {
    const xml = feedXml(selfLink(FEED_CHANNEL), selfLink(OTHER_CHANNEL));
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });
});

// What matters is what the XML means, not only how it's spelled (#325).
describe('parseChannelFeed only accepts well-formed XML with known namespaces (#325)', () => {
  const good = feedXml(header, entryXml(V1));
  const real = realisticFeed(realisticEntry(V1));
  const ATOM = 'xmlns="http://www.w3.org/2005/Atom"';
  const ytId = `<yt:channelId xmlns:yt="urn:other">${FEED_CHANNEL}</yt:channelId>`;
  const inTitle = (text: string) => feedXml(header, entryXml(V1, FEED_CHANNEL, text));
  const inAttribute = (value: string) =>
    good.replace('</entry>', `<media:content url="${value}"/></entry>`);
  const onTitle = (attributes: string) => good.replace('<title>', `<title ${attributes}>`);
  const inEntry = (fields: string) => good.replace('</entry>', `${fields}</entry>`);

  it('accepts the feeds that these tests change', () => {
    expect(parseChannelFeed(real, FEED_CHANNEL)).toEqual([V1]);
    for (const xml of [
      good,
      inTitle('x'),
      inAttribute('x'),
      onTitle('a="1" b="1"'),
      inEntry('<media:x yt:a="1" media:a="1"><new-field_1.2/></media:x>'),
    ]) {
      expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([V1]);
    }
  });

  it.each([
    ['another default namespace', real.replace(ATOM, 'xmlns="urn:other"')],
    ['yt declared again in the header', feedXml(ytId, entryXml(V1, OTHER_CHANNEL))],
    [
      'yt declared again in an entry',
      feedXml(entryXml(V1).replace(/<yt:channelId>.*<\/yt:channelId>/, ytId)),
    ],
    [
      'a default namespace on the self link',
      feedXml(selfLink(FEED_CHANNEL).replace('<link', '<link xmlns="urn:other"')),
    ],
    ['no default namespace', real.replace(` ${ATOM}`, '')],
    ['an empty default namespace', real.replace(ATOM, 'xmlns=""')],
    ['another yt namespace', real.replace('schemas/2015', 'schemas/2016')],
    ['another media namespace', real.replace('yahoo.com/mrss/', 'yahoo.com/mrss')],
    ['no yt namespace', real.replace(/xmlns:yt="[^"]*" /, '')],
    ['no media namespace', real.replace(/xmlns:media="[^"]*" /, '')],
    [
      'yt and media swapped',
      real
        .replace('xmlns:yt', 'xmlns:x')
        .replace('xmlns:media', 'xmlns:yt')
        .replace('xmlns:x', 'xmlns:media'),
    ],
    ['a namespace with a space', real.replace('2005/Atom"', '2005/Atom "')],
    ['an escaped namespace', real.replace('2005/Atom"', '2005/&#65;tom"')],
    ['one more namespace', real.replace(ATOM, `${ATOM} xmlns:atom="http://www.w3.org/2005/Atom"`)],
    ['another attribute on the root', real.replace(ATOM, `${ATOM} a="b"`)],
    ['xml:lang on the root', real.replace(ATOM, `${ATOM} xml:lang="en"`)],
    ['a namespace twice on the root', real.replace(ATOM, `${ATOM} ${ATOM}`)],
    ['the same default namespace again', onTitle(ATOM)],
    ['the same yt namespace again', onTitle('xmlns:yt="http://www.youtube.com/xml/schemas/2015"')],
    ['a new namespace inside an entry', inEntry('<media:x xmlns:a="urn:a"/>')],
    ['an undeclared prefix inside an entry', inEntry('<a:x/>')],
    ['an undeclared prefix on an attribute', inEntry('<media:x a:b="c"/>')],
    ['the xml prefix on an element', inEntry('<xml:x/>')],
    ['the xml prefix on an attribute', onTitle('xml:base="https://x/"')],
    ['the xmlns prefix on an element', inEntry('<xmlns:x/>')],
    ['a prefix in capitals', inEntry('<YT:x/>')],
  ])('rejects %s', (_, xml) => {
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });

  it('rejects the review example with two problems', () => {
    const xml = feedXml(header, '<title a="1" a="2">&unknown;</title>', entryXml(V1));
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });

  it.each([
    ['an attribute twice in the header', onTitle('a="1" a="2"')],
    ['an attribute twice with the same value', onTitle(`a="1" b="1" a='1'`)],
    ['an attribute twice in an entry', inEntry('<media:x><media:y url="1" url="2"/></media:x>')],
    ['two colons in a name', inEntry('<yt:a:b/>')],
    ['a name that ends with a colon', inEntry('<yt:/>')],
    ['a name that starts with a colon', inEntry('<:yt/>')],
    ['a name that starts with a number after its prefix', inEntry('<yt:1/>')],
    ['an attribute name that starts with a number', onTitle('1="a"')],
    ['an attribute name with two colons', onTitle('yt:a:b="c"')],
    ['attributes without a space between them', onTitle('a="1"b="2"')],
    // Only space, tab, CR and LF are spaces in XML, but not in JavaScript.
    ...['\u00a0', '\u2028', '\u3000', '\ufeff'].flatMap((space): [string, string][] => {
      const code = `U+${space.charCodeAt(0).toString(16)}`;
      return [
        [`${code} in a tag`, good.replace('<entry>', `<entry${space}>`)],
        [`${code} before an attribute`, good.replace('<title>', `<title${space}a="b">`)],
        [`${code} around =`, onTitle(`a${space}=${space}"b"`)],
        [`${code} between entries`, good.replace('<entry>', `${space}<entry>`)],
        [`${code} after the feed`, `${good}${space}`],
        [`${code} before the feed`, `${space}${good.replace(/^.*\n/, '')}`],
        [`${code} in a video id`, good.replaceAll(V1, `${V1}${space}`)],
        [`${code} as a channel id`, feedXml(channelId(space), entryXml(V1))],
      ];
    }),
  ])('rejects %s', (_, xml) => {
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });

  // Nothing is trimmed or unescaped, so ids with either are rejected, not misread.
  const alternate = `href="https://www.youtube.com/channel/${FEED_CHANNEL}"`;
  it.each([
    ['spaces around a channel id', feedXml(channelId(`\n ${FEED_CHANNEL}\n`))],
    ['spaces around a video id', good.replace(`>${V1}<`, `> ${V1} <`)],
    ['spaces around an <id>', good.replace(`yt:video:${V1}`, ` yt:video:${V1}`)],
    ['a space in rel="self"', feedXml(selfLink(FEED_CHANNEL).replace('"self"', '" self"'))],
    ['a space in a self URL', feedXml(selfLink(FEED_CHANNEL).replace('"http:', '" http:'))],
    ['a space in rel="alternate"', feedXml(`<link rel="alternate " ${alternate}/>`)],
    [
      'a space in an alternate URL',
      feedXml(`<link rel="alternate" ${alternate.replace('="', '=" ')}/>`),
    ],
    ['an escaped rel', feedXml(`<link rel="&#97;lternate" ${alternate}/>`)],
    [
      'an escaped alternate URL',
      feedXml(`<link rel="alternate" ${alternate.replace('/channel', '&#47;channel')}/>`),
    ],
    [
      "another video's escaped <id> in an entry",
      inEntry(`<media:id>yt&#58;video:${V2}</media:id>`),
    ],
    ["another video's <id> after a space", inEntry(`<media:id>\n yt:video:${V2}</media:id>`)],
  ])('rejects %s', (_, xml) => {
    expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
  });

  it.each([
    ['the five predefined entities', '&amp; &lt; &gt; &quot; &apos;'],
    [
      'numeric references',
      '&#9; &#10; &#xD; &#32; &#x1F600; &#x1f600; &#128512; &#x10FFFF; &#0065;',
    ],
    ['references to the limits', '&#xD7FF; &#xE000; &#xFFFD; &#x10000;'],
    ['double escapes', '&amp;nbsp; &amp;#0; &amp;unknown;'],
    [
      'emoji, Japanese and other text',
      '【歌枠】👨‍👩‍👧 𠮷野家 がｶﾞ ♪ ～ é \u00a0 \u3000 \u200b \ufffd',
    ],
    ['tabs and new lines', 'a\tb\nc\r\nd'],
    ['a lone > and brackets', 'a > b ]] > c ]]&gt; d'],
  ])('accepts %s in titles and attributes', (_, text) => {
    expect(parseChannelFeed(inTitle(text), FEED_CHANNEL)).toEqual([V1]);
    expect(parseChannelFeed(inAttribute(text), FEED_CHANNEL)).toEqual([V1]);
  });

  it.each([
    ['an unknown entity', '&unknown;'],
    ['an HTML entity', '&nbsp;'],
    ['an entity in capitals', '&AMP;'],
    ['a lone &', 'a & b'],
    ['an & at the end', 'a &'],
    ['an unfinished entity', '&amp'],
    ['an unfinished entity before a good one', '&am&amp;'],
    ['a URL with an unescaped &', 'https://x/?a=b&amp;c&d=e'],
    ['an empty reference', '&;'],
    ['an empty decimal reference', '&#;'],
    ['an empty hex reference', '&#x;'],
    ['a capital X in a hex reference', '&#X41;'],
    ['hex digits in a decimal reference', '&#4A;'],
    ['an unfinished numeric reference', '&#65'],
    ['a negative reference', '&#-65;'],
    ...[
      '0',
      'x0',
      '8',
      'xB',
      'x1F',
      'xD800',
      'xDFFF',
      'xFFFE',
      'xFFFF',
      'x110000',
      '9'.repeat(400),
      `x${'f'.repeat(400)}`,
    ].map((code): [string, string] => [`&#${code.slice(0, 12)};`, `&#${code};`]),
    ...['\0', '\b', '\v', '\f', '\x1b', '\x1f', '\ufffe', '\uffff', '\ud83d', '\ude00'].map(
      (char): [string, string] => [`raw U+${char.charCodeAt(0).toString(16)}`, `a${char}b`],
    ),
  ])('rejects %s in titles and attributes', (_, text) => {
    expect(() => parseChannelFeed(inTitle(text), FEED_CHANNEL)).toThrow(/feed/);
    expect(() => parseChannelFeed(inAttribute(text), FEED_CHANNEL)).toThrow(/feed/);
  });

  it('rejects ]]> in text, but accepts it in an attribute', () => {
    expect(() => parseChannelFeed(inTitle('a ]]> b'), FEED_CHANNEL)).toThrow(/feed/);
    expect(parseChannelFeed(inAttribute('a ]]> b'), FEED_CHANNEL)).toEqual([V1]);
  });

  const declared = (declaration: string) => good.replace(XML_DECLARATION, declaration);
  it.each([
    ['anything else', '<?xml broken?>'],
    ['no version', '<?xml encoding="UTF-8"?>'],
    ['another version', '<?xml version="1.1" encoding="UTF-8"?>'],
    ['another encoding', '<?xml version="1.0" encoding="Shift_JIS"?>'],
    ['the wrong order', '<?xml encoding="UTF-8" version="1.0"?>'],
    ['standalone', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'],
    ['capitals', '<?XML version="1.0" encoding="UTF-8"?>'],
    ['another target', '<?xml-stylesheet version="1.0" encoding="UTF-8"?>'],
    ['a space before it', ` ${XML_DECLARATION}`],
    ['a byte order mark before it', `\ufeff${XML_DECLARATION}`],
    ['two of them', `${XML_DECLARATION}${XML_DECLARATION}`],
  ])('rejects an XML declaration with %s', (_, declaration) => {
    expect(() => parseChannelFeed(declared(declaration), FEED_CHANNEL)).toThrow(/feed/);
  });

  it('accepts a feed with no XML declaration, which means the same', () => {
    expect(parseChannelFeed(declared(''), FEED_CHANNEL)).toEqual([V1]);
  });

  // Entities, attributes and prefixes are bigger, or quadratic code could still pass.
  const fill = (text: string, size = 400_000) => text.repeat(Math.ceil(size / text.length));
  const manyNames = Array.from({ length: 100_000 }, (_, i) => `yt:a${i}="&amp;"`).join(' ');
  it.each([
    ['entities', inTitle(fill('&amp;&#x1F600;', 1_500_000)), true],
    ['lone &s', inTitle(fill('&')), false],
    ['unfinished references', inTitle(fill('&#1')), false],
    ['one long decimal reference', inTitle(`&#${fill('9')}`), false],
    ['one long hex reference', inTitle(`&#x${fill('f')};`), false],
    ['one long reference of zeros', inTitle(`&#${fill('0')}65;`), true],
    ['different attributes', onTitle(manyNames), true],
    ['different attributes, then a repeat', onTitle(`${manyNames} yt:a0="1"`), false],
    ['prefixes', inEntry(fill('<media:x yt:a="1"/>', 1_500_000)), true],
    ['colons in a name', inEntry(`<yt${fill(':a')}/>`), false],
    ['closing brackets', inTitle(fill(']]')), true],
    ['spaces inside text', inTitle(`a${fill(' ')}b`), true],
    ['spaces between tags', inEntry(fill(' \n')), true],
    ['emoji', inTitle(fill('👨‍👩‍👧')), true],
  ])('is quick with 400 KB or more of %s', (_, xml, accepted) => {
    const start = performance.now();
    if (accepted) expect(parseChannelFeed(xml, FEED_CHANNEL)).toEqual([V1]);
    else expect(() => parseChannelFeed(xml, FEED_CHANNEL)).toThrow(/feed/);
    expect(performance.now() - start).toBeLessThan(2_000);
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
    expect(await read(fetchMock)).toMatchObject({ ids: [V1, V2], tries: 1, timers: 0 });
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
    expect(await read(fetchMock)).toMatchObject({ ids: [V1, V2], tries: 2, timers: 0 });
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
    expect(await read(fetchMock)).toMatchObject({ ids: [V1, V2], tries: 2, timers: 0 });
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
    const stoppedAfter: number[] = [];
    const fetchMock = vi.fn().mockImplementation((_url, { signal }: { signal: AbortSignal }) => {
      const start = Date.now();
      signal.addEventListener('abort', () => stoppedAfter.push(Date.now() - start));
      return respond();
    });
    const result = await read(fetchMock);
    expect(result).toMatchObject({ tries: 3, timers: 0, error: 'gave up after 15000ms' });
    expect(result.ms).toBe(15_000);
    // The total stops the third try early, because the waits used some of its time.
    expect(stoppedAfter).toEqual([5_000, 5_000, expect.any(Number)]);
    expect(stoppedAfter[2]).toBeGreaterThanOrEqual(3_000);
    expect(stoppedAfter[2]).toBeLessThan(5_000);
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

describe('fetchVideoUploaders', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads who uploaded each video in one snippet-only call', async () => {
    const items = [
      { id: 'v0', snippet: { channelId: 'UCa', channelTitle: 'A' } },
      { id: 'v1', snippet: {} },
    ];
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items }) });
    vi.stubGlobal('fetch', fetchMock);

    expect([...(await fetchVideoUploaders(['v0', 'v1', 'v2'], 'key'))]).toEqual([
      ['v0', { channelId: 'UCa', channelTitle: 'A' }],
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe('/youtube/v3/videos');
    expect(url.searchParams.get('part')).toBe('snippet');
  });

  it('throws on a failed call without the key in the message, and on more than 50 ids', async () => {
    const response = { ok: false, status: 403, statusText: '', text: async () => 'quotaExceeded' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    const error = await fetchVideoUploaders(['v0'], 'secret-key').catch((e: Error) => e);
    expect(String(error)).toContain('quotaExceeded');
    expect(String(error)).not.toContain('secret-key');

    const echo = { ...response, text: async () => 'bad request: key=secret-key, or secret-key' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(echo));
    const echoed = await fetchVideoUploaders(['v0'], 'secret-key').catch((e: Error) => e);
    expect(String(echoed)).toContain('bad request');
    expect(String(echoed)).not.toContain('secret-key');

    await expect(fetchVideoUploaders(Array(51).fill('v'), 'key')).rejects.toThrow('batch limit');
  });
});

describe('fetchVideoDetails', () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `v${i}`);
  const item = (id: string) => ({
    id,
    snippet: { title: `Title ${id}`, channelId: 'UCa', publishedAt: '2026-06-10T11:00:00Z' },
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
    expect(videos[0]).toMatchObject({
      channelId: 'UCa',
      startedAt: '2026-06-10T11:00:00Z',
      durationMin: 60,
    });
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

  it('throws on an item it cannot read, instead of losing the whole batch quietly', async () => {
    const broken = { ...item('v1'), snippet: { ...item('v1').snippet, title: 123 } };
    stubFetch({ ok: true, json: async () => ({ items: [item('v0'), broken] }) });
    await expect(fetchVideoDetails(['v0', 'v1'], 'key')).rejects.toThrow(TypeError);
  });

  it('counts a video without a channel id as failed, and never returns it (#583)', async () => {
    const { snippet, ...rest } = item('v1');
    const nameless = { ...rest, snippet: { ...snippet, channelId: undefined } };
    stubFetch({ ok: true, json: async () => ({ items: [item('v0'), nameless] }) });

    const { videos, failedCount } = await fetchVideoDetails(['v0', 'v1'], 'key');

    expect(videos.map((video) => video.id)).toEqual(['v0']);
    expect(failedCount).toBe(1);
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

describe('fetchVideoDetailsBatch (#336)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads one batch, and throws when the call fails', async () => {
    const items = [
      { id: 'v0', snippet: { title: 'T', channelId: 'UCa' }, contentDetails: { duration: 'PT1H' } },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ items }) })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: '',
        text: async () => 'quotaExceeded',
      });
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchVideoDetailsBatch(['v0', 'v1'], 'key')).toMatchObject([
      { id: 'v0', channelId: 'UCa', durationMin: 60 },
    ]);
    const error = await fetchVideoDetailsBatch(['v0'], 'key').catch((e) => e);
    expect(youtubeLimitOf(error)).toBe('daily-quota');
    await expect(fetchVideoDetailsBatch(Array(51).fill('v'), 'key')).rejects.toThrow('batch limit');
  });

  it('counts retries in the budget, and sends nothing once it is spent', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response('busy', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    const budget = new YouTubeCallBudget(2);

    const result = fetchVideoDetailsBatch(['v0'], 'key', { budget }).catch((e) => e);
    await vi.runAllTimersAsync();

    expect(await result).toBeInstanceOf(YouTubeCallBudgetExceededError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(budget.used).toBe(2);
    expect(() => new YouTubeCallBudget(-1)).toThrow(RangeError);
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

describe('YouTube 403/429 handling (#326)', () => {
  const NOW = Date.parse('2026-12-12T00:00:00Z');
  const googleError = (code: number, reason: string) =>
    JSON.stringify({ error: { code, message: 'made up', errors: [{ reason, domain: 'x' }] } });
  const failure = (status: number, body: string, retryAfter?: string) => ({
    ok: false,
    status,
    statusText: 'error',
    headers: new Headers(retryAfter === undefined ? {} : { 'Retry-After': retryAfter }),
    text: async () => body,
  });
  const stats = { ok: true, json: async () => ({ items: [{ id: 'v0', statistics: {} }] }) };

  describe('parseRetryAfter', () => {
    it.each([
      ['seconds', '7', 7000],
      ['zero seconds', '0', 0],
      ['spaces around seconds', ' 3 ', 3000],
      ['an HTTP date', 'Sat, 12 Dec 2026 00:00:20 GMT', 20_000],
      ['an HTTP date in the past', 'Fri, 11 Dec 2026 23:59:00 GMT', 0],
    ])('reads %s', (_, value, ms) => {
      expect(parseRetryAfter(value, NOW)).toBe(ms);
    });

    it.each([
      ['missing', null],
      ['empty', ''],
      ['negative', '-5'],
      ['a fraction', '1.5'],
      ['not a date', 'soon'],
    ])('ignores a value that is %s', (_, value) => {
      expect(parseRetryAfter(value, NOW)).toBeUndefined();
    });
  });

  describe('classifyYouTubeError', () => {
    it.each([
      [403, 'quotaExceeded'],
      [429, 'quotaExceeded'],
      [403, 'dailyLimitExceeded'],
      [403, 'dailyLimitExceededUnreg'],
    ])('fails a %i %s straight away, even with a short Retry-After', (status, reason) => {
      expect(classifyYouTubeError(status, googleError(status, reason), '1', NOW)).toEqual({
        retryable: false,
        limit: 'daily-quota',
      });
    });

    it('lets a quota reason win over a rate-limit reason in the same body', () => {
      const body = JSON.stringify({
        error: { errors: [{ reason: 'rateLimitExceeded' }, { reason: 'quotaExceeded' }] },
      });
      expect(classifyYouTubeError(429, body, '1', NOW)).toMatchObject({
        retryable: false,
        limit: 'daily-quota',
      });
    });

    it.each([
      ['message', { message: 'quotaExceeded', errors: [{ reason: 'rateLimitExceeded' }] }],
      ['status', { status: 'dailyLimitExceeded', details: [{ reason: 'userRateLimitExceeded' }] }],
    ])('lets a quota name in the %s win over a structured rate-limit reason', (_, error) => {
      expect(classifyYouTubeError(403, JSON.stringify({ error }), '1', NOW)).toEqual({
        retryable: false,
        limit: 'daily-quota',
      });
    });

    it('reads reasons from the newer `details` list too', () => {
      const quota = JSON.stringify({ error: { details: [{ reason: 'quotaExceeded' }] } });
      expect(classifyYouTubeError(429, quota, undefined, NOW).limit).toBe('daily-quota');
      const rate = JSON.stringify({ error: { details: [{ reason: 'rateLimitExceeded' }] } });
      expect(classifyYouTubeError(403, rate, undefined, NOW)).toEqual({
        retryable: true,
        limit: 'rate-limit',
        retryAfterMs: undefined,
      });
    });

    it.each([
      [429, 'rateLimitExceeded'],
      [403, 'rateLimitExceeded'],
      [403, 'userRateLimitExceeded'],
      [429, 'somethingNew'],
    ])('retries a %i %s after its Retry-After', (status, reason) => {
      expect(classifyYouTubeError(status, googleError(status, reason), '5', NOW)).toEqual({
        retryable: true,
        limit: 'rate-limit',
        retryAfterMs: 5000,
      });
    });

    it('retries a 429 whose body is not JSON, unless it names the quota', () => {
      expect(classifyYouTubeError(429, 'Too Many Requests', null, NOW).retryable).toBe(true);
      expect(classifyYouTubeError(429, 'quotaExceeded', null, NOW).retryable).toBe(false);
    });

    it('fails a rate limit that asks for a wait over the cap', () => {
      expect(YOUTUBE_MAX_RETRY_AFTER_MS).toBe(30_000);
      expect(classifyYouTubeError(429, '', '30', NOW).retryable).toBe(true);
      expect(classifyYouTubeError(429, '', '31', NOW)).toEqual({
        retryable: false,
        limit: 'rate-limit',
        retryAfterMs: 31_000,
      });
      expect(classifyYouTubeError(429, '', 'Sat, 12 Dec 2026 01:00:00 GMT', NOW).retryable).toBe(
        false,
      );
    });

    it.each([
      [403, googleError(403, 'forbidden')],
      [403, googleError(403, 'accessNotConfigured')],
      [403, ''],
      [400, googleError(400, 'badRequest')],
      [404, ''],
    ])('fails a %i that is not a limit straight away', (status, body) => {
      expect(classifyYouTubeError(status, body, '1', NOW)).toEqual({ retryable: false });
    });

    it('retries a 5xx', () => {
      expect(classifyYouTubeError(503, '', null, NOW)).toEqual({ retryable: true });
    });

    it.each([
      ['a message', { error: { message: 'quotaExceeded' } }],
      ['an empty reasons list', { error: { errors: [], message: 'dailyLimitExceeded' } }],
      [
        'reasons that are not strings',
        { error: { errors: [{ reason: 1 }], status: 'quotaExceeded' } },
      ],
    ])('searches the body when the JSON has no reasons: %s', (_, json) => {
      expect(classifyYouTubeError(429, JSON.stringify(json), '1', NOW)).toEqual({
        retryable: false,
        limit: 'daily-quota',
      });
    });

    it('reads a quota reason past the part of the body the message quotes', () => {
      const body = JSON.stringify({
        error: {
          message: `Daily Limit Exceeded. ${'x'.repeat(400)}`,
          errors: [{ reason: 'dailyLimitExceeded' }],
        },
      });
      expect(classifyYouTubeError(403, body, null, NOW).limit).toBe('daily-quota');
    });
  });

  describe('youtubeLimitOf', () => {
    it('reads the kind of limit from the error, not from its message', () => {
      expect(
        youtubeLimitOf(new YouTubeApiError(403, 'Daily Limit Exceeded', false, 'daily-quota')),
      ).toBe('daily-quota');
      expect(youtubeLimitOf(new YouTubeApiError(429, 'slow down', true, 'rate-limit'))).toBe(
        'rate-limit',
      );
      // Words in the message alone don't make it a limit.
      expect(youtubeLimitOf(new YouTubeApiError(403, 'quotaExceeded rateLimit', false))).toBeNull();
      expect(youtubeLimitOf(new HttpError(429, 'quotaExceeded'))).toBeNull();
      expect(youtubeLimitOf(new Error('quotaExceeded'))).toBeNull();
    });
  });

  describe('through the client', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
      vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('waits for a Retry-After in seconds before trying again', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(failure(429, googleError(429, 'rateLimitExceeded'), '10'))
        .mockResolvedValueOnce(stats);
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoStats(['v0'], 'key');
      await vi.advanceTimersByTimeAsync(9_999);
      expect(fetchMock).toHaveBeenCalledTimes(1); // not before the server said so
      await vi.advanceTimersByTimeAsync(251); // plus at most 250 ms of jitter
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(await pending).toEqual([
        { id: 'v0', viewCount: null, likeCount: null, commentCount: null },
      ]);
    });

    it('waits until an HTTP-date Retry-After', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          failure(403, googleError(403, 'userRateLimitExceeded'), 'Sat, 12 Dec 2026 00:00:04 GMT'),
        )
        .mockResolvedValueOnce(stats);
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoStats(['v0'], 'key');
      await vi.advanceTimersByTimeAsync(3_999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(251);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await expect(pending).resolves.toHaveLength(1);
    });

    it('retries a 429 without Retry-After with the usual growing waits, then gives up', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(failure(429, googleError(429, 'rateLimitExceeded')));
      vi.stubGlobal('fetch', fetchMock);

      const outcome = fetchVideoStats(['v0'], 'key').catch((error: unknown) => error);
      await vi.runAllTimersAsync();

      const error = await outcome;
      expect(error).toBeInstanceOf(YouTubeApiError);
      expect(error).toMatchObject({ status: 429, limit: 'rate-limit', retryable: true });
      expect(fetchMock).toHaveBeenCalledTimes(5); // the first try + withRetry's 4 retries
    });

    it.each([
      ['403 quotaExceeded', () => failure(403, googleError(403, 'quotaExceeded'), '1')],
      ['429 quotaExceeded', () => failure(429, googleError(429, 'quotaExceeded'), '1')],
      ['429 dailyLimitExceeded', () => failure(429, googleError(429, 'dailyLimitExceeded'))],
      ['429 with a Retry-After over the cap', () => failure(429, '', '3600')],
      ['403 forbidden', () => failure(403, googleError(403, 'forbidden'))],
      [
        '429 whose JSON only names the quota in its message',
        () => failure(429, JSON.stringify({ error: { message: 'quotaExceeded' } }), '1'),
      ],
    ])('sends nothing more after a %s', async (_, respond) => {
      const fetchMock = vi.fn().mockImplementation(async () => respond());
      vi.stubGlobal('fetch', fetchMock);

      const outcome = fetchVideoStats(['v0'], 'key').catch((error: unknown) => error);
      await vi.runAllTimersAsync();

      expect(await outcome).toMatchObject({ retryable: false });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining('[retry]'));
    });

    it('stops at the time limit (#323), even inside a Retry-After wait', async () => {
      const fetchMock = vi
        .fn()
        .mockImplementation(async () => failure(429, googleError(429, 'rateLimitExceeded'), '20'));
      vi.stubGlobal('fetch', fetchMock);

      const done = vi.fn();
      fetchVideoDetails(['v0', 'v1'], 'key', { timeoutMs: 30_000 }).then(done);
      // Tries at 0 and ~20 s; the next would be at ~40 s, past the limit.
      await vi.advanceTimersByTimeAsync(30_000);

      expect(done).toHaveBeenCalledWith({ videos: [], failedCount: 2 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each([
      ['fetchVideoStats', fetchVideoStats],
      ['fetchChannelStats', fetchChannelStats],
    ])('%s sends no retry once stopRetrying aborts during a Retry-After wait', async (_, call) => {
      // Another worker found the quota spent while this one waits out a rate limit.
      const fetchMock = vi
        .fn()
        .mockImplementation(async () => failure(429, googleError(429, 'rateLimitExceeded'), '20'));
      vi.stubGlobal('fetch', fetchMock);
      const stop = new AbortController();

      const outcome = call(['v0'], 'key', { stopRetrying: stop.signal }).catch(
        (error: unknown) => error,
      );
      await vi.advanceTimersByTimeAsync(5_000);
      stop.abort();

      // The wait ends at once with the last error, and no timer is left.
      expect(await outcome).toMatchObject({ status: 429, limit: 'rate-limit' });
      expect(vi.getTimerCount()).toBe(0);
      await vi.runAllTimersAsync();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('lets a request already sent finish when stopRetrying aborts, without a retry', async () => {
      let respond: (value: unknown) => void = () => {};
      const fetchMock = vi
        .fn()
        .mockImplementationOnce(() => new Promise((resolve) => (respond = resolve)));
      vi.stubGlobal('fetch', fetchMock);
      const stop = new AbortController();

      const pending = fetchVideoStats(['v0'], 'key', { stopRetrying: stop.signal });
      await vi.advanceTimersByTimeAsync(0);
      stop.abort();
      // The request isn't cancelled: its response is used.
      expect(fetchMock.mock.calls[0][1]?.signal).toBeUndefined();
      respond(stats);

      await expect(pending).resolves.toHaveLength(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('sends nothing at all when stopRetrying aborted before a failed try', async () => {
      const fetchMock = vi
        .fn()
        .mockImplementation(async () => failure(429, googleError(429, 'rateLimitExceeded'), '1'));
      vi.stubGlobal('fetch', fetchMock);
      const stop = new AbortController();
      stop.abort();

      const outcome = fetchVideoStats(['v0'], 'key', { stopRetrying: stop.signal }).catch(
        (error: unknown) => error,
      );
      await vi.runAllTimersAsync();

      // The first try still goes: callers check the stop before they start a batch.
      expect(await outcome).toMatchObject({ status: 429 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('still succeeds when a rate limit clears within the time limit', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(failure(429, googleError(429, 'rateLimitExceeded'), '2'))
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            items: [
              {
                id: 'v0',
                snippet: { title: 'T', channelId: 'UCa' },
                contentDetails: { duration: 'PT1M' },
              },
            ],
          }),
        });
      vi.stubGlobal('fetch', fetchMock);

      const pending = fetchVideoDetails(['v0'], 'key', { timeoutMs: 30_000 });
      await vi.advanceTimersByTimeAsync(3_000);

      const { videos, failedCount } = await pending;
      expect(videos.map((video) => video.id)).toEqual(['v0']);
      expect(failedCount).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
