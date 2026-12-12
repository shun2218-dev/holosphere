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

/** Waits until React has hydrated the bar, so a click is handled by Next. */
async function hydrated(page: Page) {
  await page.waitForFunction(() => {
    const bar = document.querySelector('[data-testid="nav-progress"]');
    const tab = document.querySelector('[data-testid="talent-view-collab"]');
    const isReact = (node: Element | null) =>
      node !== null && Object.keys(node).some((key) => key.startsWith('__reactFiber'));
    return isReact(bar) && isReact(tab);
  });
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

    // The tabs stay bright while the page under them dims.
    await expect(page.locator('main > [data-nav-keep]')).toHaveCSS('opacity', '1');
    await expect(page.locator('main > :not([data-nav-keep])').first()).toHaveCSS('opacity', '0.55');

    // The view arrives: everything goes.
    await expect(page).toHaveURL(/\/ja\/talents\?view=collab$/);
    await expect(page.getByTestId('talent-view-collab')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');
    await expect(page.locator('[data-link-pending-ring][data-pending]')).toHaveCount(0);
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

  test('without JavaScript, nothing shows', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/ja/talents');
    await expect(page.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    await expect(page.getByTestId('nav-progress')).toBeHidden();
    await context.close();
  });
});
