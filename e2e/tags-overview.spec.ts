import { expect, test } from '@playwright/test';

/**
 * Smoke journeys for the tag overview `/tags` (issue #257).
 *
 * The two boards here have the *tag* as their axis, not the talent — they moved
 * off `/analytics` for that reason. Assertions are data-independent: both boards
 * render their own empty states on the CI seed.
 */
test.describe('Tag overview', () => {
  test('renders the tag-axis boards', async ({ page }) => {
    await page.goto('/en/tags');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Tags');
    await expect(page.getByTestId('tags-engagement')).toBeVisible();
    await expect(page.getByTestId('tags-category-trends')).toBeVisible();
  });

  test('leads back to the roster', async ({ page }) => {
    await page.goto('/en/tags');
    await expect(page.getByTestId('back-to-talents')).toHaveAttribute('href', '/en/talents');
  });
});
