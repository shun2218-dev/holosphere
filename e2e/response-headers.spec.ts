import { type APIResponse, expect, test } from '@playwright/test';

/** The headers every kind of response carries (#562), from the raw first response. */
function expectHeaders(res: APIResponse, framing: 'none' | 'self' = 'none') {
  const headers = res.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['permissions-policy']).toContain('camera=()');
  // Used by the share button, so never turned off.
  expect(headers['permissions-policy']).not.toMatch(/web-share|clipboard/);
  expect(headers['x-frame-options']).toBe(framing === 'none' ? 'DENY' : 'SAMEORIGIN');
  expect(headers['content-security-policy']).toBe(
    `frame-ancestors '${framing}'; base-uri 'self'; object-src 'none'; form-action 'self'`,
  );
  expect(headers['x-powered-by']).toBeUndefined();
  // Vercel sends it: the app must not send a second one.
  expect(headers['strict-transport-security']).toBeUndefined();
}

test.describe('Response headers', () => {
  for (const [path, status] of [
    ['/ja', 200],
    ['/en/music', 200],
    ['/en/talents/pekora', 200],
    ['/', 307],
    ['/ja/analytics', 308],
    ['/ja/music/talents/miko', 308],
    ['/ja/no-such-page', 404],
    ['/apix', 404],
    ['/en/talents/zz-no-such-talent', 404],
    ['/api/ingest', 405],
    ['/api/og/song?title=Test&videos=1', 200],
    ['/ja/opengraph-image', 200],
    ['/icon.svg', 200],
    ['/manifest.webmanifest', 200],
    ['/robots.txt', 200],
    ['/sitemap.xml', 200],
    // Names that only start like Storybook's folder.
    ['/storybookx', 307],
    ['/storybook.html', 307],
    ['/ja/storybook', 404],
  ] as const) {
    test(`${path} (${status}) has them`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(status);
      expectHeaders(res);
    });
  }

  // `next start` answers the redirects of `next.config.ts` before it adds any header, so
  // only the status is checked here. They have no page to protect, just a new address.
  test('a redirect from next.config.ts still works', async ({ request }) => {
    const res = await request.get('/ja/talents/usada-pekora', { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()['x-powered-by']).toBeUndefined();
    expectHeaders(await request.get('/ja/talents/usada-pekora'));
  });

  test('a 304 has them too', async ({ request }) => {
    const { etag } = (await request.get('/ja')).headers();
    const res = await request.get('/ja', { headers: { 'if-none-match': etag } });
    expect(res.status()).toBe(304);
    expectHeaders(res);
  });

  test('scripts, styles and fonts have them and still load', async ({ page, request }) => {
    const html = await (await request.get('/ja')).text();
    const expectFile = async (path: string | undefined, extension: string) => {
      expect(path, extension).toBeTruthy();
      const res = await request.get(path ?? '');
      expect(res.status()).toBe(200);
      expectHeaders(res);
    };
    for (const extension of ['js', 'css']) {
      await expectFile(
        html.match(new RegExp(`/_next/static/[^"]+\\.${extension}`))?.[0],
        extension,
      );
    }
    // The page's HTML names no font (#674): the browser finds them in the styles.
    const font = page.waitForRequest(/\/_next\/static\/.+\.woff2/);
    await page.goto('/ja');
    await expectFile((await font).url(), 'woff2');
    const plexLoaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some((font) => font.status === 'loaded');
    });
    expect(plexLoaded).toBe(true);
  });

  // Storybook frames its own stories. The gate answers first here, with the same headers.
  for (const path of ['/storybook', '/storybook/index.html', '/storybook/assets/a.js']) {
    test(`${path} may be framed by the site itself`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(401);
      expectHeaders(res, 'self');
    });
  }

  test('no page logs that a header blocked something, and search still works', async ({ page }) => {
    const blocked: string[] = [];
    page.on('console', (message) => {
      if (/content security policy|permissions[- ]policy|refused to|nosniff/i.test(message.text()))
        blocked.push(message.text());
    });
    for (const path of ['/ja', '/ja/tags', '/en/talents/pekora', '/ja/lives', '/en/music']) {
      await page.goto(path);
    }
    const search = page.locator('main form[action$="/music"]').first();
    await search.locator('input[name="q"]').fill('stellar');
    await search.locator('input[name="q"]').press('Enter');
    await expect(page).toHaveURL(/\/en\/music\?.*q=stellar/);
    expect(blocked).toEqual([]);
  });

  // Without scripts the browser submits the form itself, which `form-action` governs.
  test('search works without JavaScript', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    try {
      const page = await context.newPage();
      // The home page's form is in the first HTML; other pages stream theirs in.
      await page.goto('/ja');
      const search = page.locator('form[action="/ja/music"]').first();
      await search.locator('input[name="q"]').fill('stellar');
      await search.locator('input[name="q"]').press('Enter');
      await expect(page).toHaveURL(/\/ja\/music\?.*q=stellar/);
    } finally {
      await context.close();
    }
  });
});
