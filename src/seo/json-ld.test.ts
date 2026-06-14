import { describe, expect, it } from 'vitest';

import { buildWebsiteJsonLd, serializeJsonLd } from './json-ld';

const BASE = 'https://holosphere.app';

describe('buildWebsiteJsonLd', () => {
  it('builds a WebSite node with a localized url and language', () => {
    const node = buildWebsiteJsonLd({ siteUrl: BASE, locale: 'ja', description: 'desc' });
    expect(node).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'HoloSphere',
      url: `${BASE}/ja`,
      description: 'desc',
      inLanguage: 'ja',
    });
  });

  it('strips a trailing slash from the site URL', () => {
    const node = buildWebsiteJsonLd({ siteUrl: `${BASE}/`, locale: 'en', description: 'd' });
    expect(node.url).toBe(`${BASE}/en`);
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
