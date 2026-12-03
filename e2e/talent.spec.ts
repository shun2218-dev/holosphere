import { expect, test } from '@playwright/test';

test.describe('Talent Detail — Persona A components (#77)', () => {
  test('renders the Trophy Case and Word Cloud after drilling into a talent', async ({ page }) => {
    // Drill in from the leaderboard's top talent — guaranteed to have hosted
    // streams, so the detail grid (which holds these components) renders.
    await page.goto('/en/analytics');
    const link = page.getByTestId(/^leaderboard-link-/).first();
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // The seeded DB carries no milestones/terms, so these may show their empty
    // states — but the components themselves must always render.
    await expect(page.getByTestId('trophy-case')).toBeVisible();
    await expect(page.getByTestId('word-cloud')).toBeVisible();

    // Resonance Replay (#134) leads the page. `talent_replay` is empty in CI, so it
    // shows its encouraging empty state — and ships no canvas/player JS on that path.
    await expect(page.getByTestId('resonance-replay')).toBeVisible();
    await expect(page.getByTestId('resonance-replay-empty')).toBeVisible();

    // Recent videos (#226). Data-independent: the talent was reached via the
    // leaderboard, so they have hosted streams — but assert grid-or-empty anyway,
    // since the section renders either way.
    await expect(
      page.getByTestId('recent-videos').or(page.getByTestId('recent-videos-empty')),
    ).toBeVisible();
  });

  test('renders the views section (no number until there is view history)', async ({ page }) => {
    // `video_stats_history` is empty in CI, so the section explains that there is not
    // enough history yet instead of showing a number and weekly bars (#386).
    await page.goto('/en/analytics');
    const link = page.getByTestId(/^leaderboard-link-/).first();
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/talents\/.+/);
    const views = page.locator('section#views');
    await expect(views.getByRole('heading', { level: 2, name: 'Views' })).toBeVisible();
    await expect(
      views.getByTestId('talent-views-total').or(views.getByTestId('talent-views-empty')),
    ).toBeVisible();
  });
});
