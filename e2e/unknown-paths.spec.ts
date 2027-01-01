import { expect, test } from '@playwright/test';

/**
 * Status codes of unknown URLs (issue #316). These check the first response
 * (`maxRedirects: 0`), because a browser hides redirects and can render a 500.
 */
const UNSUPPORTED_LANG = [
  // Not routed by the proxy, so they could match `[lang]`. `/favicon.ico` itself is
  // a real file now (#439), checked below.
  '/favicon.ico/foo',
  '/sitemap.xmlx',
  '/apix',
  '/apix/foo',
  '/apix/tags',
  '/api',
  '/api/no-such',
  // A metadata image, which used to be drawn for any first segment.
  '/api/icon',
  '/api/tags',
  '/api/tags/foo',
  '/api/music',
  '/api/music/songs',
  '/api/music/songs/foo',
  '/api/music/talents/miko',
  '/api/talents',
  '/api/talents/miko',
  '/api/talents/miko/music',
  '/api/branches/jp',
  '/api/analytics',
  '/api/orbit',
  '/api/tags?q=1',
];

/**
 * The brand files (#439). The icons are static files at the root, which the proxy
 * skips; the share cards are drawn per locale. The old generated icons under
 * `[lang]` are gone and must be 404s, not a page.
 */
const BRAND_FILES: [path: string, contentType: string][] = [
  ['/favicon.ico', 'image/x-icon'],
  ['/icon.svg', 'image/svg+xml'],
  ['/apple-icon.png', 'image/png'],
  // The web manifest and its icons (#454): matched exactly by the proxy, and served
  // as files before the 404 rewrites run.
  ['/manifest.webmanifest', 'application/manifest+json'],
  ['/icon-192.png', 'image/png'],
  ['/icon-512.png', 'image/png'],
  ['/icon-maskable-512.png', 'image/png'],
  ['/ja/opengraph-image', 'image/png'],
  ['/en/twitter-image', 'image/png'],
];

/**
 * Next streams a page's metadata to the first kind, as to a browser, and waits for it
 * for the second, which only reads HTML. Each takes a different path to the 404.
 */
const CRAWLERS = ['Googlebot/2.1', 'Twitterbot/1.0'];

test.describe('Brand files', () => {
  for (const [path, contentType] of BRAND_FILES) {
    test(`${path} is served as ${contentType}`, async ({ request }) => {
      const get = await request.get(path, { maxRedirects: 0 });
      expect(get.status()).toBe(200);
      expect(get.headers()['content-type']).toContain(contentType);
    });
  }

  // The card URLs carry no version: a CDN may keep a card a day, not for good.
  for (const path of ['/ja/opengraph-image', '/en/twitter-image']) {
    test(`${path} says how long it may be cached`, async ({ request }) => {
      const get = await request.get(path, { maxRedirects: 0 });
      expect(get.headers()['cache-control']).toBe(
        'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800',
      );
    });
  }

  // A page without metadata of its own still names the card, in its language.
  test('the not-found page names the default card with a Japanese alt', async ({ request }) => {
    const html = await (await request.get('/ja/missing', { maxRedirects: 0 })).text();
    expect(html).toMatch(/<meta property="og:image" content="[^"]*\/ja\/opengraph-image"/);
    expect(html).toMatch(/<meta property="og:image:alt" content="[^"]*タレントの歌と数字を/);
  });

  for (const path of ['/ja/icon', '/ja/apple-icon']) {
    test(`the old generated ${path} is a 404`, async ({ request }) => {
      expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(404);
    });
  }
});

test.describe('Unknown URLs', () => {
  for (const path of UNSUPPORTED_LANG) {
    test(`${path} is a 404`, async ({ request }) => {
      const get = await request.get(path, { maxRedirects: 0 });
      expect(get.status()).toBe(404);
      expect(get.headers()['content-type']).toContain('text/html');
      // The site's own page, not `/_not-found`, which Vercel serves with a 200.
      expect(await get.text()).toContain('Back to home');
      expect((await request.head(path, { maxRedirects: 0 })).status()).toBe(404);
    });
  }

  for (const [lang, heading, home] of [
    ['ja', 'ページが見つかりませんでした。', 'ホームに戻る'],
    ['en', 'This page could not be found.', 'Back to home'],
  ]) {
    for (const path of [`/${lang}/no-such-page`, `/${lang}/no/such/page`]) {
      test(`${path} is a 404 with the site's own page`, async ({ page, request }) => {
        const get = await request.get(path, { maxRedirects: 0 });
        expect(get.status()).toBe(404);
        expect((await request.head(path, { maxRedirects: 0 })).status()).toBe(404);

        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await expect(page.getByRole('banner')).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
        await expect(page.getByRole('link', { name: home })).toHaveAttribute('href', `/${lang}`);
      });
    }
  }

  for (const [lang, heading] of [
    ['ja', 'ページが見つかりませんでした。'],
    ['en', 'This page could not be found.'],
  ]) {
    // The HTML itself must show the page. Text in an inline script doesn't count.
    test(`/${lang}/no-such-page shows the page without JavaScript`, async ({
      browser,
      baseURL,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
      try {
        const page = await context.newPage();
        await page.goto(`/${lang}/no-such-page`);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }

  test('the pages that unknown URLs are sent to are 404s themselves', async ({ request }) => {
    for (const path of ['/ja/missing', '/en/missing']) {
      expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(404);
    }
  });

  // Next renders pages for crawlers separately, not from the prerendered copy.
  for (const path of ['/ja/no-such-page', '/apix']) {
    test(`${path} is a 404 for crawlers`, async ({ request }) => {
      for (const agent of CRAWLERS) {
        const headers = { 'user-agent': agent };
        expect((await request.get(path, { maxRedirects: 0, headers })).status()).toBe(404);
      }
    });
  }

  test('an unknown build asset is still a 404', async ({ request }) => {
    expect((await request.get('/_next/static/foo', { maxRedirects: 0 })).status()).toBe(404);
  });
});

/**
 * An unknown id on a dynamic route (#284). These pages used to render the
 * not-found page with a 200: they called `notFound()` under `<Suspense>`, after
 * the response had started. A browser shows the same page either way, so only
 * the raw status can tell.
 *
 * CI's dataset has talents but no songs, so every song key is unknown there.
 * Tags are left out on purpose: an unused tag is an empty view, not a 404
 * (`tag-view.spec.ts`).
 */
test.describe('Unknown ids on dynamic routes are real 404s', () => {
  const UNKNOWN_IDS = [
    '/en/music/songs/zz-no-such-song-hub-e2e',
    '/ja/music/songs/zz-no-such-song-hub-e2e',
    '/en/music/songs/zz-no-such-song-hub-e2e?sort=views',
    '/en/talents/zz-no-such-talent',
    '/ja/talents/zz-no-such-talent',
    // Like an alias, but not one: only the hand-checked names redirect.
    '/en/talents/usada-pekora-chan',
    '/en/talents/zz-no-such-talent/music',
    '/en/talents/marine/with/zz-nobody',
    '/en/talents/zz-nobody/with/marine',
    '/en/talents/marine/with/marine',
    '/en/branches/zz-not-a-branch',
    '/ja/branches/zz-not-a-branch',
    '/en/lives/zz-no-such-live',
    '/ja/lives/zz-no-such-live',
    '/en/talents/zz-no-such-talent?m=most_viewed_stream',
  ];

  for (const path of UNKNOWN_IDS) {
    test(`${path} is a 404`, async ({ request }) => {
      const get = await request.get(path, { maxRedirects: 0 });
      expect(get.status()).toBe(404);
      expect(get.headers()['content-type']).toContain('text/html');
      expect((await request.head(path, { maxRedirects: 0 })).status()).toBe(404);
    });
  }

  // A second request may be served from what the first one left in the cache.
  test('stays a 404 when asked again', async ({ request }) => {
    for (const path of [
      '/en/talents/zz-no-such-talent',
      '/en/music/songs/zz-no-such-song-hub-e2e',
    ]) {
      for (let i = 0; i < 2; i += 1) {
        expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(404);
      }
    }
  });

  for (const path of ['/en/talents/zz-no-such-talent', '/en/music/songs/zz-no-such-song-hub-e2e']) {
    test(`${path} is a 404 for crawlers`, async ({ request }) => {
      for (const agent of CRAWLERS) {
        const headers = { 'user-agent': agent };
        expect((await request.get(path, { maxRedirects: 0, headers })).status()).toBe(404);
      }
    });
  }

  test('they show the page without JavaScript', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    try {
      const page = await context.newPage();
      for (const path of UNKNOWN_IDS) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(
          path.startsWith('/ja')
            ? 'ページが見つかりませんでした。'
            : 'This page could not be found.',
        );
        await expect(page, path).toHaveTitle(/HoloSphere/);
      }
    } finally {
      await context.close();
    }
  });

  // The check must not turn a real page away.
  for (const path of [
    '/en/talents/pekora',
    '/ja/talents/sora',
    '/en/talents/pekora/music',
    '/en/talents/pekora/with/marine',
    '/en/branches/jp',
    '/ja/branches/id',
  ]) {
    test(`${path} is still a 200`, async ({ request }) => {
      const get = await request.get(path, { maxRedirects: 0 });
      expect(get.status()).toBe(200);
      expect(get.headers()['content-type']).toContain('text/html');
    });
  }
});

test.describe('Known URLs are not caught by the 404 rewrites', () => {
  for (const [path, type] of [
    ['/ja', 'text/html'],
    ['/ja/tags', 'text/html'],
    ['/en/branches/jp', 'text/html'],
    ['/sitemap.xml', 'application/xml'],
    ['/robots.txt', 'text/plain'],
    ['/ja/lives', 'text/html'],
    ['/api/og/song?title=Test&videos=1', 'image/png'],
    ['/api/og/milestone?label=Test', 'image/png'],
  ]) {
    test(`${path} is a 200`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain(type);
    });
  }

  // A card says what its address says, so a CDN may keep it a day, like the default card.
  for (const path of [
    '/api/og/song?title=ビビデバ&videos=52&talents=33&lang=ja',
    '/api/og/song?title=BIBBIDIBA&videos=52&talents=33&lang=en',
    '/api/og/milestone?label=Test&kind=most_viewed_stream',
    // Not on the list of kinds: drawn in the default style.
    '/api/og/milestone?label=Test&kind=constructor',
  ]) {
    test(`${path} is a whole picture a CDN may keep`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(200);
      expect(res.headers()['cache-control']).toBe(
        'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800',
      );
      expect((await res.body()).length).toBeGreaterThan(10_000);
    });
  }

  for (const [path, status, location] of [
    ['/', 307, '/ja'],
    ['/xx', 307, '/ja/xx'],
    ['/ja/analytics', 308, '/ja/talents?view=activity'],
    ['/ja/orbit', 308, '/ja/talents?view=collab'],
    ['/ja/music/talents/miko', 308, '/ja/talents/miko/music'],
    ['/ja/analytics/miko', 308, '/ja/talents/miko'],
    // Full-name addresses of the talents whose id is short (#425 item 7).
    ['/ja/talents/usada-pekora', 308, '/ja/talents/pekora'],
    ['/en/talents/usada-pekora', 308, '/en/talents/pekora'],
    ['/en/talents/houshou-marine/music', 308, '/en/talents/marine/music'],
    ['/ja/talents/usada-pekora/with/marine', 308, '/ja/talents/pekora/with/marine'],
    ['/ja/talents/marine/with/usada-pekora', 308, '/ja/talents/marine/with/pekora'],
    ['/en/talents/roboco-san?m=most_viewed_stream', 308, '/en/talents/roboco?m=most_viewed_stream'],
    ['/en/talents/laplus-darknesss', 308, '/en/talents/laplus'],
  ] as const) {
    test(`${path} redirects to ${location}`, async ({ request, baseURL }) => {
      const res = await request.get(path, {
        maxRedirects: 0,
        headers: { 'accept-language': 'ja' },
      });
      expect(res.status()).toBe(status);
      const url = new URL(res.headers().location, baseURL);
      expect(url.pathname + url.search).toBe(location);
    });
  }

  test('API routes keep their auth and method checks', async ({ request }) => {
    expect((await request.get('/api/ingest')).status()).toBe(405);
    expect((await request.post('/api/ingest', { data: {} })).status()).toBe(401);
    expect((await request.post('/api/revalidate-analytics')).status()).toBe(401);
  });
});
