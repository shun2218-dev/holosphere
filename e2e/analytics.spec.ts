import { expect, test } from '@playwright/test';

test.describe('Analytics dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/en/analytics');
  });

  test('renders the header and all dashboard panels', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Analytics', level: 1 })).toBeVisible();
    await expect(page.getByTestId('activity-heatmap')).toBeVisible();
    await expect(page.getByTestId('category-trends')).toBeVisible();
    await expect(page.getByTestId('engagement-by-tag')).toBeVisible();
    await expect(page.getByTestId('branch-matrix')).toBeVisible();
    await expect(page.getByTestId('airtime-leaderboard')).toBeVisible();
    await expect(page.getByTestId('celebration-calendar')).toBeVisible();
  });

  test('toggling the category-trends metric updates aria-pressed', async ({ page }) => {
    const minutes = page.getByTestId('trends-metric-minutes');
    await expect(minutes).toHaveAttribute('aria-pressed', 'false');
    await minutes.click();
    await expect(minutes).toHaveAttribute('aria-pressed', 'true');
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

    // The parent of a talent page is the Talents directory, not this dashboard.
    await page.getByTestId('back-to-talents').click();
    await expect(page.getByRole('heading', { name: 'Talents', level: 1 })).toBeVisible();
  });

  // The dashboard heatmap is now backed by the `activity_heatmap` snapshot (UI_SPEC
  // §3.4), which is stream-volume only, so it has no live-minutes toggle when the
  // snapshot is present. The toggle (in-memory fallback path) stays covered by the
  // component unit test + Storybook story, which are deterministic regardless of
  // whether the analytics snapshot exists in the environment's database.

  test('the shared nav switches between Orbit and Analytics', async ({ page }) => {
    await page.getByTestId('nav-orbit').click();
    await expect(page).toHaveURL(/\/en\/orbit$/);
    await expect(page.getByTestId('collaboration-graph')).toBeVisible();

    await page.getByTestId('nav-analytics').click();
    await expect(page.getByRole('heading', { name: 'Analytics', level: 1 })).toBeVisible();
  });
});
