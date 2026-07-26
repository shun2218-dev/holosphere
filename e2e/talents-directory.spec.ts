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
  test('renders the header, search form, and branch chips', async ({ page }) => {
    await page.goto('/en/talents');

    await expect(page.getByRole('heading', { name: 'Talents', level: 1 })).toBeVisible();
    await expect(page.getByTestId('talent-search-form')).toBeVisible();
    await expect(page.getByTestId('talent-branch-all')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('talent-directory-count')).toBeVisible();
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

    const card = page.getByTestId(/^talent-card-link-/).first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(page).toHaveURL(/\/en\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
