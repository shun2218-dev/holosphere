import { expect, type Page, test } from '@playwright/test';

/**
 * The head of each kind of page, and the files crawlers read (#440, #441). Read from
 * the raw HTML of the first response (`request.get`), which is what a crawler gets,
 * not from the page after scripts ran. CI's dataset has talents but no songs.
 */

type Head = {
  title: string;
  description: string | null;
  canonical: string | null;
  hreflang: Record<string, string>;
  og: Record<string, string>;
  twitter: Record<string, string>;
  jsonLd: Record<string, unknown>[];
};

/** The head of a page as the server sent it, parsed by the browser without running it. */
async function headOf(page: Page, html: string): Promise<Head> {
  await page.setContent(
    html.replace(/<script(?![^>]*application\/ld\+json)[\s\S]*?<\/script>/g, ''),
  );
  return page.evaluate(() => {
    const meta = (prefix: string) =>
      Object.fromEntries(
        [...document.querySelectorAll(`meta[property^="${prefix}"], meta[name^="${prefix}"]`)].map(
          (el) => [
            el.getAttribute('property') ?? el.getAttribute('name') ?? '',
            el.getAttribute('content') ?? '',
          ],
        ),
      );
    return {
      title: document.title,
      description:
        document.querySelector('meta[name="description"]')?.getAttribute('content') ?? null,
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
      hreflang: Object.fromEntries(
        [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((el) => [
          el.getAttribute('hreflang') ?? '',
          el.getAttribute('href') ?? '',
        ]),
      ),
      og: meta('og:'),
      twitter: meta('twitter:'),
      jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((el) =>
        JSON.parse(el.textContent ?? 'null'),
      ),
    };
  });
}

/** Every `@type` in the page's structured data, including inside a `@graph`. */
function typesOf(jsonLd: Record<string, unknown>[]): string[] {
  return jsonLd.flatMap((node) =>
    Array.isArray(node['@graph'])
      ? (node['@graph'] as Record<string, unknown>[]).map((inner) => String(inner['@type']))
      : [String(node['@type'])],
  );
}

const PAGES = [
  { path: '/ja', types: ['Organization', 'WebSite'] },
  { path: '/en/music', types: ['BreadcrumbList'] },
  { path: '/ja/music/songs', types: ['BreadcrumbList'] },
  { path: '/ja/talents', types: ['BreadcrumbList'] },
  { path: '/en/talents/pekora', types: ['ProfilePage', 'BreadcrumbList'] },
  { path: '/ja/talents/pekora/music', types: ['BreadcrumbList'] },
  { path: '/en/talents/marine/with/pekora', types: ['BreadcrumbList'] },
  { path: '/ja/tags', types: ['BreadcrumbList'] },
  { path: '/en/branches/jp', types: ['BreadcrumbList', 'ItemList'] },
] as const;

test.describe('Each page’s head (#440)', () => {
  for (const { path, types } of PAGES) {
    test(`${path} has its own title, canonical, hreflang, cards and structured data`, async ({
      page,
      request,
      baseURL,
    }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(200);
      const head = await headOf(page, await res.text());
      const lang = path.split('/')[1];
      const rest = path.slice(lang.length + 1);

      expect(head.title).toContain('HoloSphere');
      expect(head.description?.length ?? 0).toBeGreaterThan(20);
      expect(new URL(head.canonical ?? '', baseURL).pathname).toBe(path);
      expect(new URL(head.hreflang.ja ?? '', baseURL).pathname).toBe(`/ja${rest}`);
      expect(new URL(head.hreflang.en ?? '', baseURL).pathname).toBe(`/en${rest}`);
      expect(new URL(head.hreflang['x-default'] ?? '', baseURL).pathname).toBe(`/en${rest}`);

      expect(new URL(head.og['og:url'] ?? '', baseURL).pathname).toBe(path);
      expect(head.og['og:title']).toBe(head.title);
      expect(head.og['og:description']).toBe(head.description);
      expect(head.og['og:site_name']).toBe('HoloSphere');
      expect(head.og['og:locale']).toBe(lang === 'ja' ? 'ja_JP' : 'en_US');
      expect(head.og['og:image']).toBeTruthy();
      expect(head.twitter['twitter:card']).toBe('summary_large_image');
      expect(head.twitter['twitter:image']).toBeTruthy();

      const found = typesOf(head.jsonLd);
      // Every page has the site's own graph from the layout.
      expect(found).toEqual(expect.arrayContaining(['Organization', 'WebSite', ...types]));
    });
  }

  // AI crawlers can't wait for streamed metadata, so Next must put the tags in the
  // first <head> for them, as it does for the search engines' bots.
  for (const agent of [
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  ]) {
    const name = /compatible; (\w+)/.exec(agent)?.[1];
    test(`${name} gets the title and cards in the first <head>`, async ({ request }) => {
      const res = await request.get('/en/talents/pekora', {
        maxRedirects: 0,
        headers: { 'user-agent': agent },
      });
      expect(res.status()).toBe(200);
      const html = await res.text();
      const head = html.slice(0, html.indexOf('</head>'));
      expect(head).toMatch(/<title>[^<]*HoloSphere<\/title>/);
      expect(head).toContain('rel="canonical"');
      expect(head).toContain('property="og:title"');
      expect(head).toContain('name="description"');
    });
  }

  test('the default card is served where the cards point', async ({ page, request }) => {
    const head = await headOf(page, await (await request.get('/ja/tags')).text());
    const image = await request.get(new URL(head.og['og:image']).pathname);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toContain('image/png');
    expect(head.og['og:image:alt']).toContain('ホロライブ');
  });

  test('the talent page describes the person the header shows', async ({ page, request }) => {
    const head = await headOf(page, await (await request.get('/en/talents/pekora')).text());
    const profile = head.jsonLd.find((node) => node['@type'] === 'ProfilePage') as {
      mainEntity: { '@type': string; name: string; memberOf: { name: string } };
    };
    expect(profile.mainEntity).toMatchObject({
      '@type': 'Person',
      name: 'Usada Pekora',
      memberOf: { name: 'hololive JP' },
    });
  });

  test('the branch list counts the members the page shows', async ({ page, request }) => {
    const res = await request.get('/en/branches/jp');
    const head = await headOf(page, await res.text());
    const list = head.jsonLd.find((node) => node['@type'] === 'ItemList') as {
      numberOfItems: number;
    };
    await page.goto('/en/branches/jp');
    const stat = await page.getByTestId('branch-stat-members').textContent();
    expect(list.numberOfItems).toBe(Number(stat?.replace(/\D/g, '')));
  });
});

test.describe('Files for crawlers (#440, #441)', () => {
  test('robots.txt points to the sitemap', async ({ request }) => {
    const res = await request.get('/robots.txt', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toMatch(/^Sitemap: .*\/sitemap\.xml$/m);
    // AI search crawlers may read the site; training crawlers may not (#441).
    expect(body).toMatch(/User-Agent: OAI-SearchBot\n(User-Agent: .*\n)*Allow: \/\n/);
    expect(body).toMatch(/User-Agent: GPTBot\n(User-Agent: .*\n)*Disallow: \/\n/);
  });

  test('sitemap.xml lists the music pages and the talents, with alternates', async ({
    request,
  }) => {
    const res = await request.get('/sitemap.xml', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toContain('/en/music</loc>');
    expect(xml).toContain('/ja/music/songs</loc>');
    expect(xml).toContain('/ja/talents/pekora</loc>');
    expect(xml).toContain('hreflang="x-default"');
    expect(xml).not.toContain('view=');
    expect(xml).not.toContain('/analytics');
  });

  test('llms.txt is served as text, not sent to a locale', async ({ request }) => {
    const res = await request.get('/llms.txt', { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/plain');
    const text = await res.text();
    expect(text.startsWith('# HoloSphere')).toBe(true);
    expect(text).toContain('unofficial');
  });
});
