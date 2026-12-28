import { expect, type Page, test } from '@playwright/test';

/**
 * Every navigation inside the site looks the same (#618): the page being left stays,
 * dimmed, until the new one is ready, with no skeleton and no empty screen in between.
 *
 * `PageSuspense` relies on React keeping the old page when a fallback itself suspends in
 * a Transition, and on Next's router navigating in one. If this fails after an update of
 * Next or React, look there first.
 *
 * The song page is not here: CI's dataset has no songs. For the same reason nothing
 * links to a talent's songs, so going back stands in for a link there.
 */
const DELAY_MS = 700;

/** Holds back what loads a page's data; with `prefetches`, no link is loaded ahead either. */
async function slowPageData(page: Page, { prefetches }: { prefetches: boolean }) {
  await page.route(
    (url) => url.searchParams.has('_rsc'),
    async (route) => {
      const headers = route.request().headers();
      if (headers['next-router-prefetch'] || headers['next-router-segment-prefetch']) {
        await (prefetches ? route.continue() : route.abort());
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
      await route.continue();
    },
  );
}

interface Seen {
  /** What `<main>` showed, one entry per change: the address and the page's heading. */
  pages: string[];
  placeholders: number;
  empty: number;
}

/** Records what the page shows at every change, so nothing is missed between checks. */
async function record(page: Page) {
  await page.evaluate(() => {
    const seen: Seen = { pages: [], placeholders: 0, empty: 0 };
    const look = () => {
      // Next keeps earlier pages in the document, hidden: only what shows counts.
      const mains = [...document.querySelectorAll('main')].filter((it) => it.checkVisibility());
      const [main] = mains;
      const heading = main?.querySelector('h1')?.textContent ?? '';
      const last = seen.pages.at(-1);
      if (last !== heading) seen.pages.push(heading);
      if (mains.length !== 1 || !main.innerText.trim()) seen.empty += 1;
      const placeholder = '[data-loading-placeholder], [aria-busy="true"]';
      if (main?.matches(placeholder) || main?.querySelector(placeholder)) seen.placeholders += 1;
    };
    look();
    new MutationObserver(look).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style', 'hidden'],
    });
    (window as unknown as { seen: Seen }).seen = seen;
  });
}

const seenIn = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen);

const heading = (page: Page) =>
  page.locator('main h1').filter({ visible: true }).first().textContent();

/** Waits until React has hydrated the link, so Next handles a click on it. */
async function hydrated(page: Page, selector: string) {
  await page.waitForFunction((target) => {
    const link = [...document.querySelectorAll(target)].find((it) => it.checkVisibility());
    return !!link && Object.keys(link).some((key) => key.startsWith('__reactFiber'));
  }, selector);
}

/** One link to each kind of page, and one of each kind of filter. */
const LINKS: [name: string, from: string, link: string][] = [
  ['the home page', '/ja/lives', 'a[href="/ja"]'],
  ['the music page', '/ja/lives', 'a[href="/ja/music"]'],
  ['a filter on the music page', '/ja/music', 'main a[href^="/ja/music?"]'],
  ['the songs', '/ja/music', 'a[href="/ja/music/songs"]'],
  ['the talents', '/ja/lives', 'a[href="/ja/talents"]'],
  ['a branch among the talents', '/ja/talents', 'a[href="/ja/talents?branch=jp"]'],
  ['another view of the talents', '/ja/talents', 'a[href="/ja/talents?view=collab"]'],
  ['a talent', '/ja/talents', 'a[href="/ja/talents/pekora"]'],
  ['a pair', '/ja/talents/pekora', 'main a[href^="/ja/talents/pekora/with/"]'],
  ['a branch', '/ja/talents/pekora', 'main a[href^="/ja/branches/"]'],
  ['the tags', '/ja/lives', 'a[href="/ja/tags"]'],
  ['a tag', '/ja/talents/pekora', 'main a[href^="/ja/tags/"]'],
  ['the lives', '/ja/tags', 'a[href="/ja/lives"]'],
  ['the calendar of the lives', '/ja/lives', 'main a[href*="view=calendar"]'],
  ['a live', '/ja/lives', 'main a[href^="/ja/lives/"]'],
];

test.describe('Going to another page (#618)', () => {
  for (const [name, from, link] of LINKS) {
    for (const prefetches of [true, false]) {
      test(`${name}, ${prefetches ? 'loaded ahead' : 'not loaded ahead'}: the old page, then the new one`, async ({
        page,
      }) => {
        const problems: string[] = [];
        page.on('pageerror', (error) => problems.push(error.message));
        await slowPageData(page, { prefetches });
        await page.goto(from);
        await hydrated(page, link);
        if (prefetches) await page.waitForLoadState('networkidle');
        const before = await heading(page);
        const url = page.url();
        await record(page);

        await page
          .locator(link)
          .filter({ visible: true })
          .first()
          .evaluate((it: HTMLElement) => it.click());
        await page.waitForURL((now) => now.href !== url);
        await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
        await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');

        const after = await heading(page);
        const { pages, placeholders, empty } = await seenIn(page);
        expect(pages).toEqual(before === after ? [before] : [before, after]);
        expect({ placeholders, empty }).toEqual({ placeholders: 0, empty: 0 });
        expect(problems).toEqual([]);
      });
    }
  }

  test('back and forward, from memory and after a reload', async ({ page }) => {
    await slowPageData(page, { prefetches: true });
    await page.goto('/ja/lives');
    await hydrated(page, 'a[href="/ja/talents"]');
    await page.getByTestId('nav-talents').click();
    await expect(page).toHaveURL(/\/ja\/talents$/);
    await expect(page.getByRole('heading', { level: 1, name: 'タレント' })).toBeAttached();

    await record(page);
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'ライブ' })).toBeVisible();
    await page.goForward();
    await expect.poll(() => heading(page)).toBe('タレント');
    expect(await seenIn(page)).toEqual({
      pages: ['タレント', 'ライブ', 'タレント'],
      placeholders: 0,
      empty: 0,
    });

    // A reload empties the router's memory: going back has to load the page.
    await page.reload();
    await hydrated(page, 'a[href="/ja/lives"]');
    await record(page);
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'ライブ' })).toBeVisible();
    expect(await seenIn(page)).toEqual({
      pages: ['タレント', 'ライブ'],
      placeholders: 0,
      empty: 0,
    });
  });

  test("back to a talent's songs, which have to load", async ({ page }) => {
    await slowPageData(page, { prefetches: true });
    await page.goto('/ja/talents/pekora/music');
    const songs = await heading(page);
    await hydrated(page, 'a[href="/ja/lives"]');
    await page.getByTestId('nav-lives').click();
    await expect(page.getByRole('heading', { level: 1, name: 'ライブ' })).toBeVisible();
    await page.reload();
    await hydrated(page, 'a[href="/ja/lives"]');
    await record(page);
    await page.goBack();
    await expect.poll(() => heading(page)).toBe(songs);
    expect(await seenIn(page)).toEqual({ pages: ['ライブ', songs], placeholders: 0, empty: 0 });
  });

  test('a second link pressed while the first loads wins', async ({ page }) => {
    await slowPageData(page, { prefetches: true });
    await page.goto('/ja/lives');
    await hydrated(page, 'a[href="/ja/music"]');
    await page.waitForLoadState('networkidle');
    await record(page);
    await page.getByTestId('nav-music').evaluate((it: HTMLElement) => it.click());
    await page.waitForTimeout(DELAY_MS / 2);
    await page.getByTestId('nav-talents').evaluate((it: HTMLElement) => it.click());
    await expect(page).toHaveURL(/\/ja\/talents$/);
    // Longer than the first one takes.
    await page.waitForTimeout(DELAY_MS);
    expect(await seenIn(page)).toEqual({
      pages: ['ライブ', 'タレント'],
      placeholders: 0,
      empty: 0,
    });
  });

  test('a page that fails to load is loaded from the server instead', async ({ page }) => {
    await page.goto('/ja/lives');
    await hydrated(page, 'a[href="/ja/talents"]');
    await page.waitForLoadState('networkidle');
    await page.route(
      (url) => url.searchParams.has('_rsc'),
      (route) => route.abort(),
    );
    await page.getByTestId('nav-talents').click();
    await expect(page).toHaveURL(/\/ja\/talents$/);
    await expect(page.getByTestId('talent-card-pekora')).toBeVisible();
  });
});

test.describe('A first visit (#618)', () => {
  // The whole page waits on the first two; the others have something before their data.
  for (const path of [
    '/ja/talents/pekora',
    '/ja/tags/Minecraft',
    '/ja/music',
    '/ja/music/songs',
    '/ja/talents',
    '/ja/lives',
  ]) {
    test(`${path}: one quiet area in the HTML, a screen tall and empty`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      const busy = html.match(/<(main|div)[^>]*aria-busy="true"[^>]*><\/\1>/g) ?? [];
      expect(busy).toHaveLength(1);
      expect(busy[0]).toContain('min-h-dvh');
      expect(busy[0]).toContain('data-loading-placeholder');
      expect(html).not.toContain('animate-pulse');
    });
  }
});
