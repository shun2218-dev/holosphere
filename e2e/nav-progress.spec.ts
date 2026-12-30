import { expect, type Page, test } from '@playwright/test';

/**
 * Pressing a link shows that it worked (#490): within 0.2s the bar runs along the top,
 * the pressed tab spins and the page under the tabs dims. All of it goes once the new
 * view arrives. The network is slowed down for the page's data, so the wait is long
 * enough to see.
 */
const DELAY_MS = 1500;

/** Holds back every RSC request (navigations and prefetches) by `DELAY_MS`. */
async function slowRsc(page: Page) {
  await page.route(
    (url) => url.searchParams.has('_rsc'),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
      await route.continue();
    },
  );
}

/**
 * Holds back by `DELAY_MS` only the requests that load a page's data, not the
 * prefetches. The router then has the new route's prefetched shell at once, as it does
 * in production, and only the data is missing (#497).
 */
async function slowPageData(page: Page) {
  await page.route(
    (url) => url.searchParams.has('_rsc'),
    async (route) => {
      const headers = route.request().headers();
      if (!headers['next-router-prefetch'] && !headers['next-router-segment-prefetch']) {
        await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
      }
      await route.continue();
    },
  );
}

/** Waits until React has hydrated the bar and `link`, so a click is handled by Next. */
async function hydrated(page: Page, link = 'talent-view-collab') {
  await page.waitForFunction((testId) => {
    const bar = document.querySelector('[data-testid="nav-progress"]');
    const tab = document.querySelector(`[data-testid="${testId}"]`);
    const isReact = (node: Element | null) =>
      node !== null && Object.keys(node).some((key) => key.startsWith('__reactFiber'));
    return isReact(bar) && isReact(tab);
  }, link);
}

/**
 * Clicks `selector` and follows the bar until it has shown and gone: whether it was
 * shown, over the dimmed page being left, until the new page took its place; the most
 * placeholders seen on the way and the number left at the end (visible ones only); and
 * whether the new page was still dimmed 0.1s after its route committed (React takes a
 * moment to hear of the commit). Watched in the page, so no change is missed between
 * Playwright's checks.
 */
async function followNavigation(page: Page, selector: string) {
  return page.evaluate(
    (target) =>
      new Promise<{
        shownUntilCommit: boolean;
        placeholdersSeen: number;
        leftWhenDone: number;
        dimmedAfterCommit: boolean;
      }>((resolve, reject) => {
        const bar = document.querySelector<HTMLElement>('[data-testid="nav-progress"]');
        const link = document.querySelector<HTMLElement>(target);
        if (!bar || !link) return reject(new Error('missing element'));
        const from = location.href;
        const isDimmed = () => document.documentElement.hasAttribute('data-nav-pending');
        // Only the ones shown: Next keeps up to 3 earlier pages in the document,
        // hidden by <Activity> (`display: none`), placeholders and all.
        const placeholders = () =>
          [
            ...document.querySelectorAll(
              'main [data-loading-placeholder], main[data-loading-placeholder]',
            ),
          ].filter((element) => element.checkVisibility()).length;
        let shown = false;
        // How it was just before the commit, from the last change before it.
        let before = false;
        let shownUntilCommit = false;
        let placeholdersSeen = 0;
        let dimmedAfterCommit = false;
        let sawCommit = false;
        const check = () => {
          const state = bar.dataset.state;
          placeholdersSeen = Math.max(placeholdersSeen, placeholders());
          if (location.href === from) {
            before = state === 'shown' && isDimmed();
          } else if (!sawCommit) {
            sawCommit = true;
            shownUntilCommit = before;
            setTimeout(() => {
              dimmedAfterCommit = isDimmed();
            }, 100);
          }
          if (state === 'shown') shown = true;
          if (shown && state === 'idle') {
            observer.disconnect();
            resolve({
              shownUntilCommit,
              placeholdersSeen,
              leftWhenDone: placeholders(),
              dimmedAfterCommit,
            });
          }
        };
        const observer = new MutationObserver(check);
        observer.observe(document, { subtree: true, childList: true, attributes: true });
        setTimeout(() => reject(new Error('the bar did not show and go in 10s')), 10_000);
        link.click();
      }),
    selector,
  );
}

test.describe('Feedback while a page loads', () => {
  test('the bar, the pressed tab and the dimmed page show within 0.2s, and go when it arrives', async ({
    page,
  }) => {
    await page.goto('/ja/talents');
    await hydrated(page);
    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    await slowRsc(page);

    // Clicked and timed in the page, so Playwright's own round trips don't count.
    const elapsed = await page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const bar = document.querySelector<HTMLElement>('[data-testid="nav-progress"]');
          const tab = document.querySelector<HTMLElement>('[data-testid="talent-view-collab"]');
          const content = document.querySelector('main > :not([data-nav-keep])');
          if (!bar || !tab || !content) return reject(new Error('missing element'));
          const start = performance.now();
          tab.click();
          const tick = () => {
            const shown =
              bar.dataset.state === 'shown' &&
              tab.querySelector('[data-link-pending-ring][data-pending]') !== null &&
              document.documentElement.hasAttribute('data-nav-pending');
            if (shown) return resolve(performance.now() - start);
            if (performance.now() - start > 1000) return reject(new Error('no feedback in 1s'));
            requestAnimationFrame(tick);
          };
          tick();
        }),
    );
    expect(elapsed).toBeLessThan(200);

    // The title and the switch stay bright while the page under them dims.
    await expect(page.locator('main > [data-nav-keep]')).toHaveCSS('opacity', '1');
    await expect(page.locator('main > :not([data-nav-keep])').first()).toHaveCSS('opacity', '0.55');

    // The view arrives: everything goes.
    await expect(page).toHaveURL(/\/ja\/talents\?view=collab$/);
    await expect(page.getByTestId('talent-view-collab')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');
    await expect(page.locator('[data-link-pending-ring][data-pending]')).toHaveCount(0);
  });

  test('the person pressed on the collab map stays bright, by the アバター or the name (#524)', async ({
    page,
  }) => {
    for (const part of ['avatar', 'name'] as const) {
      await page.goto('/ja/talents?view=collab&talent=pekora');
      const testId = 'collab-ego-partner-marine';
      await expect(page.getByTestId(testId)).toBeVisible();
      await hydrated(page, testId);
      await slowRsc(page);

      // Read in the page while it waits: how much of each shows, parents counted in.
      const seen = await page.evaluate(
        ({ id, byName }) =>
          new Promise<{ person: number; veil: number; other: number }>((resolve, reject) => {
            const shown = (element: Element | null): number =>
              element
                ? Number(getComputedStyle(element).opacity) * shown(element.parentElement)
                : 1;
            const avatar = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
            const person = avatar?.closest('[data-nav-person]');
            const name = person?.querySelector<HTMLElement>('a[aria-hidden="true"]');
            const other = document.querySelector('[data-testid="collab-ego-talent-page"]');
            if (!avatar || !person || !name || !other) return reject(new Error('missing element'));
            (byName ? name : avatar).click();
            setTimeout(
              () =>
                resolve({
                  person: shown(name),
                  veil: shown(person.querySelector('.link-pending-avatar')),
                  other: shown(other),
                }),
              700,
            );
          }),
        { id: testId, byName: part === 'name' },
      );
      expect(seen.person).toBe(1);
      expect(seen.veil).toBe(1);
      expect(seen.other).toBeCloseTo(0.55, 2);
      await expect(page).toHaveURL(/[?&]from=/);
      await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });

  test('back and forward end with the bar gone', async ({ page }) => {
    await page.goto('/ja/talents');
    await hydrated(page);
    await page.getByTestId('talent-view-collab').click();
    await expect(page).toHaveURL(/\?view=collab$/);
    await slowRsc(page);

    await page.goBack();
    await expect(page).toHaveURL(/\/ja\/talents$/);
    await expect(page.getByTestId('talent-view-roster')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');
  });

  test('a link to the page shown starts nothing', async ({ page }) => {
    await page.goto('/ja/talents');
    await hydrated(page);
    await slowRsc(page);
    await page.getByTestId('talent-view-roster').click();
    // Longer than the threshold: still idle.
    await page.waitForTimeout(400);
    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
  });

  test('the page shown with its query written another way starts nothing', async ({ page }) => {
    // The 「すべて」 chip links to `?q=a+b`: the same page as `?q=a%20b`.
    await page.goto('/ja/talents?q=a%20b');
    await hydrated(page);
    const all = page.getByTestId('talent-branch-all');
    await expect(all).toHaveAttribute('href', '/ja/talents?q=a+b');
    await slowRsc(page);
    await all.click();
    await page.waitForTimeout(400);
    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');
  });

  test('the bar goes on until the new page has its data, over the page being left (#497, #618)', async ({
    page,
  }) => {
    await page.goto('/ja/music');
    await hydrated(page, 'nav-talents');
    // Let the links' prefetches finish, so the router has the routes' shells.
    await page.waitForLoadState('networkidle');
    await slowPageData(page);

    // 楽曲 → タレント一覧
    const toTalents = await followNavigation(page, '[data-testid="nav-talents"]');
    await expect(page).toHaveURL(/\/ja\/talents$/);
    expect(toTalents).toEqual({
      shownUntilCommit: true,
      placeholdersSeen: 0,
      leftWhenDone: 0,
      dimmedAfterCommit: false,
    });

    // タレント一覧 → タレントのページ
    const card = page.getByTestId(/^talent-card-/).first();
    await expect(card).toBeVisible();
    const talentId = ((await card.getAttribute('data-testid')) ?? '').replace('talent-card-', '');
    await hydrated(page, `talent-card-${talentId}`);
    await page.waitForLoadState('networkidle');
    const toTalent = await followNavigation(page, `[data-testid="talent-card-${talentId}"]`);
    await expect(page).toHaveURL(new RegExp(`/ja/talents/${talentId}$`));
    expect(toTalent).toEqual({
      shownUntilCommit: true,
      placeholdersSeen: 0,
      leftWhenDone: 0,
      dimmedAfterCommit: false,
    });

    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');
  });

  test('without JavaScript, nothing shows', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/ja/talents');
    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    await expect(page.getByTestId('nav-progress')).toBeHidden();
    await context.close();
  });
});
