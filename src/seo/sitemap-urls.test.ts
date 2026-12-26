import { describe, expect, it, vi } from 'vitest';

import { buildSitemapEntries, MAX_SITEMAP_URLS, talentsWithMusic } from './sitemap-urls';

const BASE = 'https://holosphere.app';

describe('buildSitemapEntries', () => {
  it('emits every static + talent page once per locale', () => {
    const entries = buildSitemapEntries({ siteUrl: BASE, talentIds: ['pekora', 'fubuki'] });
    // (6 static + 3 branches + 2 talents) × 2 locales (en, ja).
    expect(entries).toHaveLength(22);
  });

  it('lists every past live', () => {
    const urls = buildSitemapEntries({ siteUrl: BASE, talentIds: [], liveSlugs: ['6th-fes'] }).map(
      (e) => e.url,
    );
    expect(urls).toContain(`${BASE}/ja/lives/6th-fes`);
    expect(urls).toContain(`${BASE}/en/lives/6th-fes`);
  });

  it('emits one entry per branch — a closed vocabulary, so they are enumerable', () => {
    const urls = buildSitemapEntries({ siteUrl: BASE, talentIds: [] }).map((e) => e.url);
    for (const branch of ['jp', 'en', 'id']) {
      expect(urls).toContain(`${BASE}/en/branches/${branch}`);
      expect(urls).toContain(`${BASE}/ja/branches/${branch}`);
    }
  });

  it('lists neither the retired routes nor the presentations that replaced them', () => {
    const urls = buildSitemapEntries({ siteUrl: BASE, talentIds: [] }).map((e) => e.url);
    expect(urls.some((url) => url.endsWith('/analytics') || url.endsWith('/orbit'))).toBe(false);
    // A presentation is not a separate page; the collection's bare URL is canonical.
    expect(urls.some((url) => url.includes('view='))).toBe(false);
    expect(urls).toContain(`${BASE}/en/talents`);
  });

  it('lists the tag overview but NOT individual tags — that vocabulary is unbounded', () => {
    const urls = buildSitemapEntries({ siteUrl: BASE, talentIds: [] }).map((e) => e.url);
    expect(urls).toContain(`${BASE}/en/tags`);
    expect(urls.some((url) => url.includes('/tags/'))).toBe(false);
  });

  it('builds the home entry with full hreflang alternates', () => {
    const entries = buildSitemapEntries({ siteUrl: BASE, talentIds: [] });
    const enHome = entries.find((e) => e.url === `${BASE}/en`);
    expect(enHome).toMatchObject({
      url: `${BASE}/en`,
      changeFrequency: 'daily',
      priority: 1,
      alternates: {
        languages: {
          en: `${BASE}/en`,
          ja: `${BASE}/ja`,
          'x-default': `${BASE}/en`,
        },
      },
    });
  });

  it('maps talent ids to locale-prefixed talent-detail URLs', () => {
    const entries = buildSitemapEntries({ siteUrl: BASE, talentIds: ['pekora'] });
    const urls = entries.map((e) => e.url);
    expect(urls).toContain(`${BASE}/en/talents/pekora`);
    expect(urls).toContain(`${BASE}/ja/talents/pekora`);
    const talent = entries.find((e) => e.url === `${BASE}/ja/talents/pekora`);
    expect(talent?.priority).toBe(0.6);
    expect(talent?.alternates?.languages?.['x-default']).toBe(`${BASE}/en/talents/pekora`);
  });

  it('strips a trailing slash from the site URL', () => {
    const entries = buildSitemapEntries({ siteUrl: `${BASE}/`, talentIds: [] });
    expect(entries.every((e) => !e.url.includes('//en') && !e.url.includes('//ja'))).toBe(true);
    expect(entries.some((e) => e.url === `${BASE}/en`)).toBe(true);
  });

  it('dates home and the music lists by the song rollup, and gives the others no date', () => {
    const entries = buildSitemapEntries({
      siteUrl: BASE,
      talentIds: ['pekora'],
      talentMusicIds: ['pekora'],
      songKeys: ['アイドル'],
      musicUpdatedAt: '2026-12-04T01:00:00.000Z',
    });
    const at = (url: string) => entries.find((e) => e.url === url);
    for (const url of [
      `${BASE}/ja/talents/pekora`,
      `${BASE}/ja/tags`,
      `${BASE}/en/branches/jp`,
      `${BASE}/ja/talents/pekora/music`,
      `${BASE}/ja/music/songs/${encodeURIComponent('アイドル')}`,
    ]) {
      expect(at(url)).toBeDefined();
      expect(at(url)).not.toHaveProperty('lastModified');
    }
    for (const url of [`${BASE}/ja`, `${BASE}/ja/music`, `${BASE}/en/music/songs`]) {
      expect(at(url)?.lastModified).toBe('2026-12-04T01:00:00.000Z');
    }

    const without = buildSitemapEntries({ siteUrl: BASE, talentIds: [] });
    expect(without.every((e) => !('lastModified' in e))).toBe(true);
  });

  it('lists the music collections, each talent with music, and every song, encoded', () => {
    const urls = buildSitemapEntries({
      siteUrl: BASE,
      talentIds: ['pekora', 'sora'],
      talentMusicIds: ['pekora'],
      songKeys: ['アイドル', 'mixed-nuts'],
    }).map((e) => e.url);
    expect(urls).toContain(`${BASE}/en/music`);
    expect(urls).toContain(`${BASE}/ja/music/songs`);
    expect(urls).toContain(`${BASE}/ja/talents/pekora/music`);
    expect(urls).not.toContain(`${BASE}/ja/talents/sora/music`);
    expect(urls).toContain(`${BASE}/ja/music/songs/%E3%82%A2%E3%82%A4%E3%83%89%E3%83%AB`);
    expect(urls).toContain(`${BASE}/en/music/songs/mixed-nuts`);
    // A pair of talents is reached from the talent page, not listed.
    expect(urls.some((url) => url.includes('/with/'))).toBe(false);
  });

  it('lists a song with a % in its name at the address its page answers (#352)', () => {
    const entries = buildSitemapEntries({
      siteUrl: BASE,
      talentIds: [],
      songKeys: ['100%-love'],
    });
    const song = entries.find((entry) => entry.url.endsWith('/ja/music/songs/100~25-love'));
    expect(song?.alternates?.languages).toMatchObject({
      en: `${BASE}/en/music/songs/100~25-love`,
    });
    expect(entries.map((entry) => entry.url).join(' ')).not.toContain('%25');
  });

  it('stays within one file, dropping the least covered songs first', () => {
    const songKeys = Array.from({ length: 30_000 }, (_, i) => `song-${i}`);
    const entries = buildSitemapEntries({ siteUrl: BASE, talentIds: ['pekora'], songKeys });
    expect(entries.length).toBeLessThanOrEqual(MAX_SITEMAP_URLS);
    const urls = entries.map((e) => e.url);
    expect(urls).toContain(`${BASE}/en/talents/pekora`);
    expect(urls).toContain(`${BASE}/en/music/songs/song-0`);
    expect(urls).not.toContain(`${BASE}/en/music/songs/song-29999`);
  });

  it('lists each URL once', () => {
    const urls = buildSitemapEntries({
      siteUrl: BASE,
      talentIds: ['pekora'],
      talentMusicIds: ['pekora'],
      songKeys: ['a', 'b'],
    }).map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
  });
});

describe('talentsWithMusic (#454)', () => {
  it('lists talents on the catalog and talents with only karaoke streams, in roster order', async () => {
    const karaoke = new Set(['kanade']);
    const ids = await talentsWithMusic(
      ['pekora', 'kanade', 'sora', 'nobody'],
      new Set(['pekora', 'sora']),
      async (id) => karaoke.has(id),
    );
    expect(ids).toEqual(['pekora', 'kanade', 'sora']);
  });

  it('asks about karaoke only for talents the catalog misses', async () => {
    const hasKaraoke = vi.fn(async () => false);
    await talentsWithMusic(['pekora', 'kanade'], new Set(['pekora']), hasKaraoke);
    expect(hasKaraoke.mock.calls).toEqual([['kanade']]);
  });
});
