import { expect, test } from '@playwright/test';

test.describe('Talent Detail — Persona A components (#77)', () => {
  test('renders the Trophy Case and Word Cloud after drilling into a talent', async ({ page }) => {
    // Drill in from the leaderboard's top talent — guaranteed to have hosted
    // streams, so the detail grid (which holds these components) renders.
    await page.goto('/en/analytics');
    const link = page.getByTestId(/^leaderboard-link-/).first();
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/analytics\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // The seeded DB carries no milestones/terms, so these may show their empty
    // states — but the components themselves must always render.
    await expect(page.getByTestId('trophy-case')).toBeVisible();
    await expect(page.getByTestId('word-cloud')).toBeVisible();
  });
});
