import { expect, test } from '@playwright/test';

/**
 * Smoke journeys for the tag view `/tags/[tag]` (issue #253).
 *
 * Data-independence: CI seeds the demo dataset, whose tag vocabulary is not
 * guaranteed, so the assertions here are the ones that hold for ANY dataset —
 * the empty state and the breadcrumb. The filtering/ordering matrix (including
 * the no-shaming roster ordering) lives in `tag-view.test.ts`.
 */
test.describe('Tag view', () => {
  test('a tag nobody has used renders an empty state, not a 404', async ({ page }) => {
    await page.goto('/en/tags/zz-no-such-tag');
    await expect(page.getByTestId('tag-empty')).toBeVisible();
    await expect(page.getByText('This page could not be found')).toHaveCount(0);
  });

  test('leads back to the roster', async ({ page }) => {
    await page.goto('/en/tags/zz-no-such-tag');
    await expect(page.getByTestId('back-to-talents')).toHaveAttribute('href', '/en/talents');
  });

  // NOT covered here: a path containing an invalid percent sequence (e.g.
  // `/tags/%E0%A4%A`) is rejected by the framework ("failed to decode param" →
  // 500) *before* any page code runs — the same pre-existing behavior the song
  // hub spec documents. `tagFromParam`'s malformed-decode branch is pinned by
  // its unit tests instead.
});
