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
  /** The address and the new page's own content, one entry per change. */
  steps: string[];
  placeholders: number;
  empty: number;
}

/**
 * Records what the page shows at every change, so nothing is missed between checks.
 * `shows` is content that only the page being opened has.
 */
async function record(page: Page, shows?: string) {
  await page.evaluate((target) => {
    const seen: Seen = { pages: [], steps: [], placeholders: 0, empty: 0 };
    const start = location.href;
    const look = () => {
      // Next keeps earlier pages in the document, hidden: only what shows counts.
      const mains = [...document.querySelectorAll('main')].filter((it) => it.checkVisibility());
      const [main] = mains;
      const heading = main?.querySelector('h1')?.textContent ?? '';
      const last = seen.pages.at(-1);
      if (last !== heading) seen.pages.push(heading);
      if (target) {
        const there = [...document.querySelectorAll(target)].some((it) => it.checkVisibility());
        const step = `${location.href === start ? 'old' : 'new'} address, ${there ? 'new' : 'old'} content`;
        if (seen.steps.at(-1) !== step) seen.steps.push(step);
      }
      if (mains.length !== 1 || !main.innerText.trim()) seen.empty += 1;
      const placeholder = '[data-loading-placeholder], [aria-busy="true"]';
      if (main?.matches(placeholder) || main?.querySelector(placeholder)) seen.placeholders += 1;
    };
    look();
    new MutationObserver(look).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style', 'hidden', 'aria-current'],
    });
    (window as unknown as { seen: Seen }).seen = seen;
  }, shows);
}

const seenIn = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen }).seen);

const heading = (page: Page) =>
  page.locator('main h1').filter({ visible: true }).first().textContent();

/**
 * Waits until React has hydrated the link, so Next handles a click on it, and until the
 * first visit's quiet area is gone: the header can be ready before the page below it.
 */
async function hydrated(page: Page, selector: string) {
  await page.waitForFunction((target) => {
    const link = [...document.querySelectorAll(target)].find((it) => it.checkVisibility());
    if (document.querySelector('main [data-loading-placeholder], main[aria-busy="true"]'))
      return false;
    return !!link && Object.keys(link).some((key) => key.startsWith('__reactFiber'));
  }, selector);
}

const MENU_BUTTON = 'button[aria-haspopup="dialog"]';
const testId = (id: string) => `[data-testid="${id}"]`;

/**
 * One link to each kind of page, and one of each kind of filter. `shows` is content of the
 * page it opens that the page before doesn't have: a filter keeps the heading, so the
 * heading alone can't tell that anything arrived.
 */
const LINKS: { name: string; from: string; link: string; shows: string }[] = [
  { name: 'the home page', from: '/ja/lives', link: 'a[href="/ja"]', shows: testId('home-tags') },
  {
    name: 'the music page',
    from: '/ja/lives',
    link: 'a[href="/ja/music"]',
    shows: testId('music-videos-heading'),
  },
  {
    name: 'a filter on the music page',
    from: '/ja/music',
    link: 'main a[href="/ja/music?karaoke=1"]',
    shows: `${testId('facet-format-karaoke')}[data-checked]`,
  },
  {
    name: 'the songs',
    from: '/ja/music',
    link: 'a[href="/ja/music/songs"]',
    shows: testId('songs-empty'),
  },
  {
    name: 'the talents',
    from: '/ja/lives',
    link: 'a[href="/ja/talents"]',
    shows: testId('talent-card-pekora'),
  },
  {
    // Chosen, and with nobody from another branch left in the list.
    name: 'a branch among the talents',
    from: '/ja/talents',
    link: 'a[href="/ja/talents?branch=jp"]',
    shows: `main:not(:has(${testId('talent-card-watson-amelia')})) ${testId('talent-branch-JP')}[aria-current="true"]`,
  },
  {
    name: 'another view of the talents',
    from: '/ja/talents',
    link: 'a[href="/ja/talents?view=collab"]',
    shows: testId('collab-entry'),
  },
  {
    name: 'a talent',
    from: '/ja/talents',
    link: 'a[href="/ja/talents/pekora"]',
    shows: testId('recent-videos'),
  },
  {
    name: 'a pair',
    from: '/ja/talents/pekora',
    link: 'main a[href="/ja/talents/pekora/with/marine"]',
    shows: testId('pair-summary'),
  },
  {
    name: 'a branch',
    from: '/ja/talents/pekora',
    link: 'main a[href="/ja/branches/jp"]',
    shows: testId('branch-summary'),
  },
  {
    name: 'the tags',
    // Only the menu and the footer have it (#636).
    from: '/ja/lives',
    link: 'dialog a[href="/ja/tags"]',
    shows: testId('tags-category-trends'),
  },
  {
    name: 'a tag',
    from: '/ja/talents/pekora',
    link: 'main a[href="/ja/tags/Minecraft"]',
    shows: testId('tag-summary'),
  },
  {
    name: 'the lives',
    from: '/ja/tags',
    link: 'a[href="/ja/lives"]',
    shows: testId('live-8th-fes'),
  },
  {
    name: 'the calendar of the lives',
    from: '/ja/lives',
    link: 'main a[href*="view=calendar"]',
    shows: testId('live-calendar'),
  },
  {
    name: 'a live',
    from: '/ja/lives',
    link: 'main a[href="/ja/lives/8th-fes"]',
    shows: testId('live-cast'),
  },
];

test.describe('Going to another page (#618)', () => {
  for (const { name, from, link, shows } of LINKS) {
    for (const prefetches of [true, false]) {
      test(`${name}, ${prefetches ? 'loaded ahead' : 'not loaded ahead'}: the old page, then the new one`, async ({
        page,
      }) => {
        const problems: string[] = [];
        page.on('pageerror', (error) => problems.push(error.message));
        await slowPageData(page, { prefetches });
        await page.goto(from);
        if (link.startsWith('dialog')) {
          await hydrated(page, MENU_BUTTON);
          await page.locator(MENU_BUTTON).click();
        }
        await hydrated(page, link);
        if (prefetches) await page.waitForLoadState('networkidle');
        const url = page.url();
        await record(page, shows);

        await page
          .locator(link)
          .filter({ visible: true })
          .first()
          .evaluate((it: HTMLElement) => it.click());
        await page.waitForURL((now) => now.href !== url);
        await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
        await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');

        const { steps, placeholders, empty } = await seenIn(page);
        // Both at once: never the new address over the old page, or the other way round.
        expect(steps).toEqual(['old address, old content', 'new address, new content']);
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
    await expect(page.getByRole('heading', { level: 1, name: 'Talents タレント' })).toBeAttached();

    await record(page);
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Lives ライブ' })).toBeVisible();
    await page.goForward();
    await expect.poll(() => heading(page)).toBe('Talents タレント');
    expect(await seenIn(page)).toMatchObject({
      pages: ['Talents タレント', 'Lives ライブ', 'Talents タレント'],
      placeholders: 0,
      empty: 0,
    });

    // A reload empties the router's memory: going back has to load the page.
    await page.reload();
    await hydrated(page, 'a[href="/ja/lives"]');
    await record(page);
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Lives ライブ' })).toBeVisible();
    expect(await seenIn(page)).toMatchObject({
      pages: ['Talents タレント', 'Lives ライブ'],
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
    await expect(page.getByRole('heading', { level: 1, name: 'Lives ライブ' })).toBeVisible();
    await page.reload();
    await hydrated(page, 'a[href="/ja/lives"]');
    await record(page);
    await page.goBack();
    await expect.poll(() => heading(page)).toBe(songs);
    expect(await seenIn(page)).toMatchObject({
      pages: ['Lives ライブ', songs],
      placeholders: 0,
      empty: 0,
    });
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
    expect(await seenIn(page)).toMatchObject({
      pages: ['Lives ライブ', 'Talents タレント'],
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
    // In order: the click's own request (not a link loaded ahead) fails, then the document.
    const requests: string[] = [];
    const isTalents = (url: string) => new URL(url).pathname === '/ja/talents';
    page.on('requestfailed', (request) => {
      const headers = request.headers();
      const ahead = headers['next-router-prefetch'] || headers['next-router-segment-prefetch'];
      if (isTalents(request.url()) && headers.rsc && !ahead) requests.push('navigation failed');
    });
    page.on('request', (request) => {
      if (isTalents(request.url()) && request.isNavigationRequest()) requests.push('document');
    });
    await page.evaluate(() => {
      (window as unknown as { sameDocument: boolean }).sameDocument = true;
    });
    await page.getByTestId('nav-talents').click();
    await expect(page).toHaveURL(/\/ja\/talents$/);
    await expect(page.getByTestId('talent-card-pekora')).toBeVisible();
    expect(requests).toEqual(['navigation failed', 'document']);
    expect(await page.evaluate(() => 'sameDocument' in window)).toBe(false);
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

  test("a talent's songs: the title is there before the scripts run", async ({ request }) => {
    const html = await (await request.get('/ja/talents/pekora/music')).text();
    const title = html.indexOf('<h1');
    expect(title).toBeGreaterThan(-1);
    // What streams in later is in hidden elements at the end.
    const later = html.indexOf('<div hidden id="S:');
    if (later !== -1) expect(title).toBeLessThan(later);
    expect(html).not.toContain('animate-pulse');
  });
});
