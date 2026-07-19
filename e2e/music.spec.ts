import { expect, test } from '@playwright/test';

/**
 * Smoke journeys for the `/music` catalog (epic #153, issue #155). Per the
 * requirements (§7 / Strict Lead note 7), e2e stays a thin smoke layer — the
 * exhaustive matrix lives in Vitest (`src/domain/music*.test.ts`) and the
 * Storybook play tests.
 *
 * Data-independence: CI seeds the demo dataset (`HOLOLIVE_DATASET`), which
 * contains no cover/original streams, so the catalog legitimately renders its
 * empty state there — while a local run against restored production data shows
 * a full grid. Like the analytics suite, every assertion here must hold in
 * both worlds: structural checks accept grid-or-empty, and result-dependent
 * coverage (card contents, pagination targets) stays in unit/story tests.
 *
 * Zero-JS contract (GWT 8, as amended on epic #153): every control is a plain
 * `<Link>` or GET `<form>` — the URL is the only state, so each interaction is
 * proven by the *URL* it produces. Fully script-less browsing is NOT part of
 * the contract: under Cache Components the request-bound section streams into
 * the static shell via the framework's inline scripts, so with scripting
 * disabled the shell renders but the streamed catalog stays hidden — a
 * site-wide characteristic recorded on epic #153.
 */
test.describe('Music catalog', () => {
  test('renders the header, search form, facet bar, and results section', async ({ page }) => {
    await page.goto('/en/music');
    await expect(page.getByRole('heading', { name: 'Music', level: 1 })).toBeVisible();
    await expect(page.getByTestId('music-search-form')).toBeVisible();
    await expect(page.getByTestId('music-facet-bar')).toBeVisible();
    // Grid with data, encouraging empty state without — both are valid renders.
    await expect(
      page.getByTestId('music-grid').or(page.getByTestId('music-grid-empty')),
    ).toBeVisible();
    await expect(page.getByTestId('music-caveat')).toBeVisible();
  });

  test('the shared nav reaches Music and marks it active', async ({ page }) => {
    await page.goto('/en/analytics');
    await page.getByTestId('nav-music').click();
    await expect(page).toHaveURL(/\/en\/music$/);
    await expect(page.getByTestId('nav-music')).toHaveAttribute('aria-current', 'page');
  });

  test.describe('with JavaScript disabled', () => {
    test.use({ javaScriptEnabled: false });

    test('the prerendered static shell still renders', async ({ page }) => {
      await page.goto('/en/music');
      await expect(page.getByRole('heading', { name: 'Music', level: 1 })).toBeVisible();
      await expect(page.getByTestId('nav-music')).toBeVisible();
    });
  });

  test.describe('URL-driven journey (GWT 8: links and GET forms only)', () => {
    test('search and facet selection round-trip through the URL', async ({ page }) => {
      await page.goto('/en/music');

      // GET-form search: the URL becomes the shareable state (GWT 1).
      await page.getByTestId('music-search-input').fill('cover');
      await page.getByTestId('music-search-input').press('Enter');
      await expect(page).toHaveURL(/\?q=cover/);
      await expect(
        page.getByTestId('music-grid').or(page.getByTestId('music-grid-empty')),
      ).toBeVisible();

      // Facet chip = plain link; selecting it keeps q and marks the chip current.
      await page.getByTestId('facet-type-cover').click();
      await expect(page).toHaveURL(/type=cover/);
      await expect(page).toHaveURL(/q=cover/);
      await expect(page.getByTestId('facet-type-cover')).toHaveAttribute('aria-current', 'true');

      // Clear-all drops the facet but keeps the search text.
      await page.getByTestId('facet-clear-all').click();
      await expect(page).toHaveURL(/q=cover/);
      await expect(page).not.toHaveURL(/type=/);
    });
  });
});
