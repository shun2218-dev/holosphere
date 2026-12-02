import { expect, test } from '@playwright/test';

/**
 * Smoke journeys for the branch view `/branches/[branch]` (issue #255).
 *
 * Branches are a closed vocabulary, so unlike the tag view every path here is
 * known and prerendered — these assertions hold for any dataset that has a JP
 * roster, which the CI seed does. The membership/ordering matrix (including the
 * no-shaming roster ordering) lives in `branch-view.test.ts`. Here, one same-day
 * pair checks that the page uses the roster file's order.
 */
test.describe('Branch view', () => {
  test('lists the branch members and its activity', async ({ page }) => {
    await page.goto('/en/branches/jp');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('JP');
    await expect(page.getByTestId('branch-stats')).toBeVisible();
    await expect(page.getByTestId('branch-members')).toBeVisible();
  });

  for (const [lang, unit] of [
    ['ja', 'アソビ★まわり隊！'],
    ['en', 'ASOBI★MAWARI-TAI!'],
  ]) {
    test(`/${lang}/branches/jp fits a 320px screen, with the longest unit name`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(`/${lang}/branches/jp`);
      const rows = page.getByTestId('branch-members').locator('li');
      await expect(rows.first()).toBeVisible();
      // CI seeds everyone. Elsewhere, this unit may not be in the database.
      if (process.env.CI) await expect(rows.filter({ hasText: unit })).toHaveCount(4);
      const tooWide = await rows.evaluateAll((all) =>
        all.filter((row) => row.scrollWidth > row.clientWidth).map((row) => row.textContent),
      );
      expect(tooWide).toEqual([]);
    });
  }

  test('people who debuted on the same day are in the roster file order', async ({ page }) => {
    await page.goto('/ja/branches/jp');
    const members = page.getByTestId('branch-members');
    await expect(members).toBeVisible();
    // By ID, these two would be the other way round.
    const pair = members.locator('a[href$="/suzuna-tsuzuri"], a[href$="/hyakuto-kyoko"]');
    // CI seeds everyone. Elsewhere, they may not be in the database.
    if (process.env.CI || (await pair.count()) === 2) {
      await expect(pair).toContainText(['鈴鳴つづり', '百灯キョーコ']);
    }
  });

  test('leads back to the roster', async ({ page }) => {
    await page.goto('/en/branches/jp');
    await expect(page.getByTestId('back-to-talents')).toHaveAttribute('href', '/en/talents');
  });

  test('an id outside the closed vocabulary not-founds', async ({ page }) => {
    // Unlike a tag, a branch id that is not one of the three is a wrong URL.
    await page.goto('/en/branches/zz-not-a-branch');
    await expect(page.getByText('This page could not be found')).toBeVisible();
  });

  test('the old DEV_IS URLs lead to JP', async ({ page, request }) => {
    // The first response, because a browser hides a redirect.
    for (const path of ['/ja/branches/dev_is', '/ja/branches/DEV_IS']) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(308);
      expect(response.headers().location).toBe('/ja/branches/jp');
    }
    for (const branch of ['dev_is', 'DEV_IS']) {
      await page.goto(`/en/talents?branch=${branch}`);
      await expect(page.getByTestId('talent-branch-JP')).toHaveAttribute('aria-current', 'true');
      await page.goto(`/en/music?branch=${branch}`);
      await expect(page.getByTestId('facet-branch-jp')).toHaveAttribute('aria-current', 'true');
    }
  });

  test('a talent page links to its branch', async ({ page }) => {
    await page.goto('/en/talents/sora');
    await expect(page.getByTestId('talent-branch-link')).toHaveAttribute('href', '/en/branches/jp');
  });
});
