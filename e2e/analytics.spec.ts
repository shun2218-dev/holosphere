import { expect, test } from '@playwright/test';

test.describe('Analytics dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/analytics');
  });

  test('renders the header and all four dashboard panels', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Analytics', level: 1 })).toBeVisible();
    await expect(page.getByTestId('activity-heatmap')).toBeVisible();
    await expect(page.getByTestId('branch-matrix')).toBeVisible();
    await expect(page.getByTestId('airtime-leaderboard')).toBeVisible();
    await expect(page.getByTestId('celebration-calendar')).toBeVisible();
  });

  test('toggling the heatmap metric updates aria-pressed', async ({ page }) => {
    const minutes = page.getByTestId('heatmap-metric-minutes');
    await expect(minutes).toHaveAttribute('aria-pressed', 'false');
    await minutes.click();
    await expect(minutes).toHaveAttribute('aria-pressed', 'true');
  });

  test('the shared nav switches between Orbit and Analytics', async ({ page }) => {
    await page.getByTestId('nav-orbit').click();
    await expect(page.getByRole('heading', { name: /HoloSphere/i, level: 1 })).toBeVisible();

    await page.getByTestId('nav-analytics').click();
    await expect(page.getByRole('heading', { name: 'Analytics', level: 1 })).toBeVisible();
  });
});
