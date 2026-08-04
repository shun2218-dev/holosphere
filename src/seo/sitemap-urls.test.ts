import { describe, expect, it } from 'vitest';

import { buildSitemapEntries } from './sitemap-urls';

const BASE = 'https://holosphere.app';

describe('buildSitemapEntries', () => {
  it('emits every static + talent page once per locale', () => {
    const entries = buildSitemapEntries({ siteUrl: BASE, talentIds: ['pekora', 'fubuki'] });
    // (3 static + 4 branches + 2 talents) × 2 locales (en, ja).
    expect(entries).toHaveLength(18);
  });

  it('emits one entry per branch — a closed vocabulary, so they are enumerable', () => {
    const urls = buildSitemapEntries({ siteUrl: BASE, talentIds: [] }).map((e) => e.url);
    for (const branch of ['jp', 'dev_is', 'en', 'id']) {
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
      changeFrequency: 'weekly',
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

  it('applies lastModified when provided and omits it otherwise', () => {
    const date = new Date('2026-01-01T00:00:00.000Z');
    const withDate = buildSitemapEntries({ siteUrl: BASE, talentIds: [], lastModified: date });
    expect(withDate[0].lastModified).toBe(date);

    const without = buildSitemapEntries({ siteUrl: BASE, talentIds: [] });
    expect(without[0]).not.toHaveProperty('lastModified');
  });
});
