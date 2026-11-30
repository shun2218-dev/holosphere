import { expect, test } from '@playwright/test';

/**
 * Smoke journeys for the `/talents` directory (epic #222, issue #224). Like the
 * music suite, e2e stays a thin smoke layer — the exhaustive matrix lives in
 * Vitest (`src/domain/talent-directory.test.ts`, `talent-url.test.ts`) and the
 * Storybook play tests.
 *
 * Data-independence: CI seeds the demo dataset, so the roster size differs from
 * a local run against restored production data. Every assertion here holds in
 * both worlds: structural checks accept results-or-empty, and anything that
 * depends on *which* talents exist stays in unit/story tests.
 *
 * Zero-JS contract: the search is a GET form and every chip is a `<Link>`, so
 * each interaction is proven by the URL it produces.
 */
test.describe('Talents directory', () => {
  test('renders the heading, search form, branches and pictures', async ({ page }) => {
    await page.goto('/en/talents');

    await expect(page.getByRole('heading', { name: 'Talents', level: 1 })).toBeAttached();
    await expect(page.getByTestId('talent-search-form')).toBeVisible();
    await expect(page.getByTestId('talent-branch-all')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('talent-directory-note')).toBeVisible();

    // One card each: "All" counts the same people as the list.
    const cards = page.getByTestId(/^talent-card-/);
    await expect(page.getByTestId('talent-branch-all')).toHaveText(`All ${await cards.count()}`);

    // Only the first two rows load early, straight from YouTube.
    const images = page.locator('main ul img');
    const eager = await images.evaluateAll(
      (all) => all.filter((img) => (img as HTMLImageElement).loading === 'eager').length,
    );
    expect(eager).toBeGreaterThan(0);
    expect(eager).toBeLessThanOrEqual(12);
    const urls = await images.evaluateAll((all) => all.map((img) => img.getAttribute('src') ?? ''));
    expect(urls.filter((url) => !url.startsWith('https://i.ytimg.com/'))).toEqual([]);
  });

  test('a branch chip filters via the URL and toggles back off', async ({ page }) => {
    await page.goto('/en/talents');

    await page.getByTestId('talent-branch-JP').click();
    await expect(page).toHaveURL(/\/en\/talents\?branch=jp$/);
    await expect(page.getByTestId('talent-branch-JP')).toHaveAttribute('aria-current', 'true');

    // Selecting the active chip again clears the branch.
    await page.getByTestId('talent-branch-JP').click();
    await expect(page).toHaveURL(/\/en\/talents$/);
  });

  test('a query nothing matches shows the empty state, not a broken grid', async ({ page }) => {
    await page.goto('/en/talents?q=zzz-no-such-talent-e2e');

    await expect(page.getByTestId('talent-directory-empty')).toBeVisible();
    await expect(page.getByTestId('talent-clear-filters')).toBeVisible();
  });

  test('the nav reaches the directory and a card links into the talent page', async ({ page }) => {
    await page.goto('/en');
    await page.getByTestId('nav-talents').click();
    await expect(page).toHaveURL(/\/en\/talents$/);

    const card = page.getByTestId(/^talent-card-/).first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(page).toHaveURL(/\/en\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('the view links open the collaboration map and the activity view', async ({ page }) => {
    for (const view of ['collab', 'activity']) {
      await page.goto('/ja/talents');
      await page.getByTestId(`talent-view-${view}`).click();
      await expect(page).toHaveURL(new RegExp(`/ja/talents\\?view=${view}$`));
      await expect(page.getByTestId(`talent-view-${view}`)).toHaveAttribute('aria-current', 'true');
    }
  });

  for (const width of [360, 390, 820, 1024, 1280]) {
    test(`fits the screen at ${width}px, with targets of at least 44px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const lang of ['ja', 'en']) {
        await page.goto(`/${lang}/talents`);
        const card = page.getByTestId(/^talent-card-/).first();
        await expect(card).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        const columns = await page
          .locator('main section ul')
          .first()
          .evaluate((ul) => getComputedStyle(ul).gridTemplateColumns.split(' ').length);
        expect(columns).toBe(width < 640 ? 3 : width < 1024 ? 4 : 6);

        const targets = page.locator(
          '[data-testid="talent-view-switch"] a, [data-testid^="talent-branch-"], [data-testid="talent-search-form"] button',
        );
        for (const box of await targets.evaluateAll((all) =>
          all.map((el) => el.getBoundingClientRect().toJSON()),
        )) {
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
      }
    });
  }
});

test.describe('Talents directory without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the whole list and the site links show', async ({ page }) => {
    await page.goto('/ja/talents');
    await expect(page.getByTestId(/^talent-card-/).last()).toBeVisible();
    await expect(page.getByTestId('talent-directory-note')).toBeVisible();
    await expect(page.getByRole('link', { name: '楽曲', exact: true })).toBeVisible();
  });

  test('search and branches still work', async ({ page }) => {
    await page.goto('/en/talents?branch=jp');
    await expect(page.getByTestId('talent-branch-JP')).toHaveAttribute('aria-current', 'true');

    await page.getByTestId('talent-search-input').fill('zzz-no-such-talent-e2e');
    await page.getByTestId('talent-search-form').getByRole('button').click();
    await expect(page).toHaveURL(/\/en\/talents\?branch=jp&q=zzz-no-such-talent-e2e$/);
    await expect(page.getByTestId('talent-directory-empty')).toBeVisible();

    await page.getByTestId('talent-clear-filters').click();
    await expect(page).toHaveURL(/\/en\/talents$/);
    await expect(page.getByTestId(/^talent-card-/).first()).toBeVisible();
  });
});
