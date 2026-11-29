import { expect, type Page, test } from '@playwright/test';

/**
 * Smoke journeys for a talent's music sub-view `/talents/[talentId]/music`
 * (epic #153, issue #157; moved beneath the talent in #251). Thin smoke layer
 * per the requirements: the ranking / attribution matrix lives in Vitest
 * (`oshi-song-top.test.ts`, `music.test.ts`) and the Storybook play tests
 * (`OshiSongTop`, the TalentScoped stories of the shared catalog components).
 *
 * Data-independence: CI seeds the demo dataset (`HOLOLIVE_DATASET`) — real
 * talents (e.g. `sora`) but NO cover/original streams. So on CI every talent
 * page renders with the encouraging empty states, which is itself the QA edge
 * case "talent with zero music videos". Populated journeys (TOP 5 ranks,
 * collab attribution, talent-name links from the catalog) are covered by
 * unit + story tests and verified manually on restored production data.
 */
async function expectNotFound(page: Page) {
  await expect(page.getByText('This page could not be found')).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
}

test.describe('Talent music sub-view', () => {
  test('an unknown talent id not-founds', async ({ page }) => {
    await page.goto('/en/talents/zz-no-such-talent/music');
    await expectNotFound(page);
  });

  test('renders the header, own-history TOP section, and scoped controls', async ({ page }) => {
    // Choices without results are hidden; a selected one always shows.
    await page.goto('/en/talents/sora/music?type=cover');

    // Header: name, discography fact line, catalog cross-link, talent backlink.
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sora');
    await expect(page.getByTestId('talent-music-counts')).toBeVisible();
    await expect(page.getByTestId('talent-music-catalog-link')).toHaveAttribute(
      'href',
      '/en/music',
    );
    // The parent of a sub-view is its object, not the section it used to live in.
    await expect(page.getByTestId('talent-music-back')).toHaveAttribute('href', '/en/talents/sora');

    // The one ranked section renders (empty-encouraging on the CI seed).
    await expect(page.getByTestId('oshi-song-top')).toBeVisible();

    // Shared controls are scoped to this page's base path, branch group hidden.
    await expect(page.getByTestId('music-search-form')).toHaveAttribute(
      'action',
      '/en/talents/sora/music',
    );
    await expect(page.getByTestId('facet-type-cover')).toHaveAttribute(
      'href',
      '/en/talents/sora/music',
    );
    await expect(page.getByTestId('facet-branch-jp')).not.toBeAttached();

    // Grid renders (data) or encourages (CI seed) — both valid.
    await expect(
      page.getByTestId('music-grid').or(page.getByTestId('music-grid-empty')),
    ).toBeVisible();
  });

  test('facet selection round-trips through the scoped URL', async ({ page }) => {
    await page.goto('/en/talents/sora/music?type=cover');
    await expect(page.getByTestId('facet-type-cover')).toHaveAttribute('aria-current', 'true');
    await page.getByTestId('facet-type-cover').click();
    await expect(page).toHaveURL(/\/en\/talents\/sora\/music$/);
  });

  test('an old branch filter, which has no chip here, can be cleared', async ({ page }) => {
    await page.goto('/en/talents/sora/music?q=phony&branch=en');
    await page.getByTestId('facet-clear-all').click();
    await expect(page).toHaveURL(/\/en\/talents\/sora\/music\?q=phony$/);
  });

  test('the old /music/talents/[id] address still resolves, keeping its view state', async ({
    page,
  }) => {
    // Links shared before the move must keep working — that is the whole point
    // of the 308, and the query has to survive or a shared filtered view resets.
    await page.goto('/en/music/talents/sora?type=cover');
    await expect(page).toHaveURL(/\/en\/talents\/sora\/music\?type=cover$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sora');
  });
});
