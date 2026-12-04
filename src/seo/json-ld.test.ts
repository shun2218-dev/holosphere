import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import {
  buildBreadcrumbJsonLd,
  buildItemListJsonLd,
  buildSiteJsonLd,
  buildSongJsonLd,
  buildTalentJsonLd,
  organizationId,
  type SongRecording,
  serializeJsonLd,
} from './json-ld';

const BASE = 'https://holosphere.app';

/**
 * The parts of Schema.org these nodes use, and what each needs: the checks a rich
 * results test makes, as far as a unit test can (`@context`, `@type`, required
 * fields, absolute URLs, positions from 1).
 */
function expectAbsolute(url: unknown) {
  expect(typeof url).toBe('string');
  expect(() => new URL(url as string)).not.toThrow();
}

function expectListItems(items: readonly { position: number }[]) {
  expect(items.map((item) => item.position)).toEqual(items.map((_, index) => index + 1));
}

describe('buildSiteJsonLd', () => {
  const site = buildSiteJsonLd({
    siteUrl: `${BASE}/`,
    locale: 'ja',
    description: ja.meta.rootDescription,
    disclaimer: ja.meta.siteDisclaimer,
  });
  const [organization, website] = site['@graph'];

  it('is one graph: the site as publisher, and the website it publishes', () => {
    expect(site['@context']).toBe('https://schema.org');
    expect(organization).toMatchObject({ '@type': 'Organization', name: 'HoloSphere', url: BASE });
    expect(website).toMatchObject({
      '@type': 'WebSite',
      name: 'HoloSphere',
      url: `${BASE}/ja`,
      inLanguage: 'ja',
      publisher: { '@id': organizationId(BASE) },
    });
    expect(organization['@id']).toBe(`${BASE}/#organization`);
  });

  it('says the site is unofficial, in both languages', () => {
    expect(organization.description).toContain('非公式');
    expect(organization.description).toContain('カバー株式会社');
    expect(en.meta.siteDisclaimer).toMatch(/unofficial/);
    expect(en.meta.siteDisclaimer).toMatch(/not affiliated with COVER/);
  });

  it("searches the way the site's search form does", () => {
    const action = website.potentialAction;
    expect(action['@type']).toBe('SearchAction');
    expect(action.target.urlTemplate).toBe(`${BASE}/ja/music?q={search_term_string}`);
    expect(action['query-input']).toBe('required name=search_term_string');
  });
});

describe('buildBreadcrumbJsonLd', () => {
  it('lists the trail from home, with absolute URLs and positions from 1', () => {
    const node = buildBreadcrumbJsonLd(BASE, [
      { name: 'HoloSphere', path: '/ja' },
      { name: 'タレント', path: '/ja/talents' },
      { name: '兎田ぺこら', path: '/ja/talents/pekora' },
    ]);
    expect(node['@type']).toBe('BreadcrumbList');
    expectListItems(node.itemListElement);
    expect(node.itemListElement.at(-1)).toMatchObject({
      '@type': 'ListItem',
      name: '兎田ぺこら',
      item: `${BASE}/ja/talents/pekora`,
    });
    for (const item of node.itemListElement) expectAbsolute(item.item);
  });
});

describe('buildItemListJsonLd', () => {
  it('counts exactly the items it lists, in order', () => {
    const items = [
      { name: 'ときのそら', path: '/ja/talents/sora' },
      { name: 'ロボ子さん', path: '/ja/talents/roboco' },
      { name: 'さくらみこ', path: '/ja/talents/miko' },
    ];
    const node = buildItemListJsonLd(BASE, { name: 'JP', items });
    expect(node['@type']).toBe('ItemList');
    expect(node.numberOfItems).toBe(3);
    expect(node.itemListElement).toHaveLength(3);
    expectListItems(node.itemListElement);
    expect(node.itemListElement.map((item) => item.name)).toEqual(items.map((item) => item.name));
    expect(node.itemListElement[1].url).toBe(`${BASE}/ja/talents/roboco`);
  });

  it('is an empty list, not a missing one, with nothing to list', () => {
    expect(buildItemListJsonLd(BASE, { name: 'x', items: [] }).numberOfItems).toBe(0);
  });
});

describe('buildTalentJsonLd', () => {
  it('is a profile page about one person, with their branch and channel', () => {
    const node = buildTalentJsonLd({
      siteUrl: BASE,
      path: '/ja/talents/pekora',
      name: '兎田ぺこら',
      branch: 'hololive JP',
      channelUrl: 'https://www.youtube.com/channel/UC1DCedRgGHBdm81E1llLhOQ',
    });
    expect(node['@type']).toBe('ProfilePage');
    expect(node.mainEntity).toEqual({
      '@type': 'Person',
      name: '兎田ぺこら',
      url: `${BASE}/ja/talents/pekora`,
      memberOf: { '@type': 'Organization', name: 'hololive JP' },
      sameAs: ['https://www.youtube.com/channel/UC1DCedRgGHBdm81E1llLhOQ'],
    });
    expect(node.publisher).toEqual({ '@id': organizationId(BASE) });
  });

  it('names no branch for someone who graduated', () => {
    const node = buildTalentJsonLd({
      siteUrl: BASE,
      path: '/ja/talents/kiryu-coco',
      name: '桐生ココ',
      branch: null,
      channelUrl: null,
    });
    expect(node.mainEntity).toEqual({
      '@type': 'Person',
      name: '桐生ココ',
      url: `${BASE}/ja/talents/kiryu-coco`,
    });
  });

  it('leaves out a channel the page does not link to', () => {
    const node = buildTalentJsonLd({
      siteUrl: BASE,
      path: '/en/talents/x',
      name: 'X',
      branch: 'hololive EN',
      channelUrl: null,
    });
    expect(node.mainEntity).not.toHaveProperty('sameAs');
  });
});

describe('buildSongJsonLd', () => {
  // The same shape the song page gives its video cards (`SongVideoItem`).
  const cards: SongRecording[] = [
    {
      id: 'abc123',
      title: '【歌ってみた】アイドル / 兎田ぺこら',
      kind: 'cover',
      talents: [{ name: '兎田ぺこら', href: '/ja/talents/pekora' }],
      startedAt: '2023-05-01T12:00:00.000Z',
      viewCount: 1234567,
    },
    {
      id: 'def456',
      title: 'アイドル cover',
      kind: 'cover',
      talents: [
        { name: '宝鐘マリン', href: '/ja/talents/marine' },
        { name: 'Guest', href: null },
      ],
      startedAt: '2023-06-01T12:00:00.000Z',
      viewCount: null,
    },
  ];
  const node = buildSongJsonLd({
    siteUrl: BASE,
    path: '/ja/music/songs/%E3%82%A2%E3%82%A4%E3%83%89%E3%83%AB',
    name: 'アイドル',
    description: '「アイドル」の動画2本と、参加した2名のタレント。',
    recordings: cards,
  });

  it('is the song, with one recording per card shown', () => {
    expect(node['@type']).toBe('MusicComposition');
    expect(node.name).toBe('アイドル');
    expectAbsolute(node.url);
    expect(node.recordedAs).toHaveLength(cards.length);
    for (const recording of node.recordedAs) {
      expect(recording['@type']).toBe('MusicRecording');
      expectAbsolute(recording.url);
    }
  });

  it('has the views each card shows, and none for a hidden count', () => {
    expect(node.recordedAs[0].interactionStatistic).toEqual({
      '@type': 'InteractionCounter',
      interactionType: 'https://schema.org/WatchAction',
      userInteractionCount: cards[0].viewCount,
    });
    expect(node.recordedAs[1]).not.toHaveProperty('interactionStatistic');
  });

  it('names everyone on the card, linking only those with a page', () => {
    expect(node.recordedAs[1].byArtist).toEqual([
      { '@type': 'Person', name: '宝鐘マリン', url: `${BASE}/ja/talents/marine` },
      { '@type': 'Person', name: 'Guest' },
    ]);
    expect(node.recordedAs[0].url).toBe('https://www.youtube.com/watch?v=abc123');
    expect(node.recordedAs[0].datePublished).toBe(cards[0].startedAt);
  });
});

describe('buildSongJsonLd with a dance cover', () => {
  it('lists it on the page but not as a recording of the song', () => {
    const base = { talents: [], startedAt: '2024-01-01T00:00:00.000Z', viewCount: 10 };
    const node = buildSongJsonLd({
      siteUrl: BASE,
      path: '/en/music/songs/idol',
      name: 'Idol',
      description: 'd',
      recordings: [
        { ...base, id: 'sung', title: 'Idol cover', kind: 'cover' },
        { ...base, id: 'danced', title: 'Idol dance', kind: 'dance' },
        { ...base, id: 'own', title: 'Idol', kind: 'original' },
      ],
    });
    expect(node.recordedAs.map((recording) => recording.url)).toEqual([
      'https://www.youtube.com/watch?v=sung',
      'https://www.youtube.com/watch?v=own',
    ]);
  });
});

describe('serializeJsonLd', () => {
  it('escapes `<` so the payload cannot break out of a <script> tag', () => {
    const out = serializeJsonLd({ x: '</script><script>alert(1)</script>' });
    expect(out).not.toContain('</script>');
    expect(out).toContain('\\u003c/script>');
  });

  it('round-trips to the original object', () => {
    const data = { '@type': 'WebSite', name: 'HoloSphere' };
    expect(JSON.parse(serializeJsonLd(data))).toEqual(data);
  });
});
