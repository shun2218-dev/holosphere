import { expect, test } from '@playwright/test';

/**
 * Smoke journeys for the `/music` catalog (epic #153, issue #155). Per the
 * requirements (§7 / Strict Lead note 7), e2e stays a thin smoke layer — the
 * exhaustive matrix lives in Vitest (`src/domain/music*.test.ts`) and the
 * Storybook play tests.
 *
 * Zero-JS contract (GWT 8, as amended in the epic): every control is a plain
 * `<Link>` or GET `<form>` — the URL is the only state, so each interaction
 * below is proven by asserting the *URL* it produces, not client-side state.
 * Fully script-less browsing is NOT part of the contract: under Cache
 * Components the request-bound section streams into the static shell via the
 * framework's inline scripts, so with scripting disabled the shell renders but
 * the streamed catalog stays hidden — a site-wide characteristic (analytics
 * pages stream the same way), recorded on epic #153.
 */
test.describe('Music catalog', () => {
  test('renders the header, search form, facet bar, and grid', async ({ page }) => {
    await page.goto('/en/music');
    await expect(page.getByRole('heading', { name: 'Music', level: 1 })).toBeVisible();
    await expect(page.getByTestId('music-search-form')).toBeVisible();
    await expect(page.getByTestId('music-facet-bar')).toBeVisible();
    await expect(page.getByTestId('music-grid')).toBeVisible();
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
    test('search → facet → page 2 round-trips through the URL', async ({ page }) => {
      await page.goto('/en/music');

      // GET-form search: the URL becomes the shareable state (GWT 1).
      await page.getByTestId('music-search-input').fill('cover');
      await page.getByTestId('music-search-input').press('Enter');
      await expect(page).toHaveURL(/\?q=cover/);
      await expect(page.getByTestId('music-grid')).toBeVisible();

      // Facet chip = plain link; selecting it drops the page param and keeps q.
      await page.getByTestId('facet-type-cover').click();
      await expect(page).toHaveURL(/type=cover/);
      await expect(page.getByTestId('facet-type-cover')).toHaveAttribute('aria-current', 'true');

      // Pagination link → page 2; a full server round-trip renders the grid.
      await page.getByTestId('pagination-page-2').click();
      await expect(page).toHaveURL(/page=2/);
      await expect(page.getByTestId('music-grid')).toBeVisible();

      // Card links are direct external YouTube watch URLs (no JS interception).
      const firstCard = page.getByTestId(/^song-card-link-/).first();
      await expect(firstCard).toHaveAttribute('href', /youtube\.com\/watch\?v=/);
    });
  });
});
