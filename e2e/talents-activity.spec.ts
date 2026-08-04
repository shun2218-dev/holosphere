import { expect, test } from '@playwright/test';

/**
 * The **activity** presentation of the talent collection (`?view=activity`),
 * which absorbed `/analytics` in the OOUI restructure. The tag-axis boards
 * (engagement by tag, category trends) moved to `/tags` and are covered by
 * `tags-overview.spec.ts`.
 */
test.describe('Talents — activity view', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/en/talents?view=activity');
  });

  test('renders the roster-activity panels', async ({ page }) => {
    await expect(page.getByTestId('activity-heatmap')).toBeVisible();
    await expect(page.getByTestId('branch-matrix')).toBeVisible();
    await expect(page.getByTestId('airtime-leaderboard')).toBeVisible();
    await expect(page.getByTestId('celebration-calendar')).toBeVisible();
  });

  test('does NOT carry the tag-axis boards — those live on /tags now', async ({ page }) => {
    await expect(page.getByTestId('engagement-by-tag')).toHaveCount(0);
    await expect(page.getByTestId('category-trends')).toHaveCount(0);
  });

  test('the view switch marks the active presentation', async ({ page }) => {
    await expect(page.getByTestId('talent-view-activity')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('talent-view-roster')).not.toHaveAttribute('aria-current');
  });

  test('drills down from the leaderboard to a talent page and back to the directory', async ({
    page,
  }) => {
    const link = page.getByTestId(/^leaderboard-link-/).first();
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('back-to-talents')).toBeVisible();

    // The parent of a talent page is the Talents directory, not this view.
    await page.getByTestId('back-to-talents').click();
    await expect(page.getByTestId('talent-view-switch')).toBeVisible();
  });

  // The dashboard heatmap is now backed by the `activity_heatmap` snapshot (UI_SPEC
  // §3.4), which is stream-volume only, so it has no live-minutes toggle when the
  // snapshot is present. The toggle (in-memory fallback path) stays covered by the
  // component unit test + Storybook story, which are deterministic regardless of
  // whether the analytics snapshot exists in the environment's database.

  test('the view switch moves between presentations without leaving the collection', async ({
    page,
  }) => {
    await page.getByTestId('talent-view-collab').click();
    await expect(page).toHaveURL(/\/en\/talents\?view=collab$/);
    await expect(page.getByTestId('collaboration-graph')).toBeVisible();

    // The default presentation serializes to the BARE collection path.
    await page.getByTestId('talent-view-roster').click();
    await expect(page).toHaveURL(/\/en\/talents$/);
  });
});
