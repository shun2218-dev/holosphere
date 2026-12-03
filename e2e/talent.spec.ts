import { expect, test } from '@playwright/test';

test.describe('Talent Detail — Persona A components (#77)', () => {
  test('renders the Trophy Case and recent videos after drilling into a talent', async ({
    page,
  }) => {
    // Drill in from the leaderboard's top talent — guaranteed to have hosted
    // streams, so the detail grid (which holds these components) renders.
    await page.goto('/en/analytics');
    const link = page.getByTestId(/^leaderboard-link-/).first();
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // The seeded DB carries no milestones, so this may show its empty state — but
    // the component itself must always render.
    await expect(page.getByTestId('trophy-case')).toBeVisible();
    // The word cloud, the content mix and the stacked activity chart are gone (#388).
    await expect(page.getByTestId('word-cloud')).toHaveCount(0);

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
    await expect(page.locator('section#recent')).toBeVisible();

    // Games, when there are any, link to their tag page; collaborators to their page.
    const game = page.getByTestId(/^top-game-/).first();
    if ((await game.count()) > 0) {
      await expect(game).toHaveAttribute('href', /^\/en\/tags\//);
    }
    const partner = page.getByTestId(/^collaborator-(?!row-)/).first();
    if ((await partner.count()) > 0) {
      await expect(partner).toHaveAttribute('href', /^\/en\/talents\/[^/]+$/);
    }
  });

  test('renders the desktop Growth & trends section (empty state until history exists)', async ({
    page,
  }) => {
    // Desktop Chrome (1280px) ≥ the `lg` breakpoint, so the desktop-only growth
    // section is visible. `video_stats_history` is empty in CI, so it shows the
    // encouraging empty state rather than the Recharts chart — and crucially the
    // chart library is never fetched on this path (loader is desktop+data gated).
    await page.goto('/en/analytics');
    const link = page.getByTestId(/^leaderboard-link-/).first();
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/talents\/.+/);
    await expect(page.getByTestId('growth-trend')).toBeVisible();
    await expect(page.getByTestId('growth-trend-empty')).toBeVisible();
  });
});
