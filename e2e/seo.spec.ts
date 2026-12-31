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

  // One list makes both (#701).
  for (const path of [
    '/en/talents/pekora',
    '/ja/talents/pekora/music',
    '/en/talents/pekora/with/marine',
    '/ja/branches/jp',
  ]) {
    test(`${path} shows the trail that it describes to search engines`, async ({ page }) => {
      await page.goto(path);
      const trail = page.getByTestId('breadcrumb');
      const described = await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((scripts) =>
          scripts
            .map((script) => JSON.parse(script.textContent ?? '{}'))
            .find((data) => data['@type'] === 'BreadcrumbList')
            .itemListElement.map(({ name, item }: { name: string; item: string }) => ({
              name,
              path: new URL(item).pathname,
            })),
        );
      const names = trail.getByRole('listitem').locator('a, [aria-current="page"]');
      await expect(names).toHaveText(described.map(({ name }: { name: string }) => name));
      const paths = await trail
        .getByRole('link')
        .evaluateAll((links) =>
          links.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
        );
      expect(paths).toEqual(described.slice(0, -1).map(({ path }: { path: string }) => path));
    });
  }

  // The same place on every page, whatever is beside or under it.
  for (const width of [390, 1280]) {
    test(`the trail is at one place on every page at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const places = new Set<string>();
      for (const path of [
        '/ja/branches/jp',
        '/ja/talents/pekora',
        '/ja/talents/pekora/music',
        '/ja/talents/pekora/with/marine',
        '/ja/lives/aqua-iro-super-dream',
      ]) {
        await page.goto(path);
        const box = await page.getByTestId('breadcrumb').getByRole('list').boundingBox();
        places.add(`${box?.x},${box?.y},${box?.height}`);
      }
      expect([...places]).toHaveLength(1);
    });
  }

  test('the default card is served where the cards point', async ({ page, request }) => {
    const head = await headOf(page, await (await request.get('/ja/tags')).text());
    const image = await request.get(new URL(head.og['og:image']).pathname);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toContain('image/png');
    // The alt describes the card itself, in the page's language (#439).
    expect(head.og['og:image:alt']).toContain('タレントの歌と数字を');
    expect(head.og['og:image:alt']).toContain('非公式');
    // Social sites cache the card for a day, not for good: a new card still shows.
    expect(image.headers()['cache-control']).toContain('s-maxage=86400');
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
    await expect(page.getByTestId('branch-summary')).toContainText(
      `${list.numberOfItems} active talents`,
    );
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
