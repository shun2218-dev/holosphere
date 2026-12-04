import { expect, test } from '@playwright/test';

import { ENDED_ACTIVITIES } from '../src/data/ended-activities';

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

  test('counts the active members, as /talents does, and lists the rest apart (#429)', async ({
    page,
  }) => {
    const ended = new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId));
    const idsIn = (testId: string) =>
      page
        .getByTestId(testId)
        .locator('a')
        .evaluateAll((all) => all.map((a) => a.getAttribute('href')?.split('/').pop() ?? ''));

    for (const branch of ['JP', 'EN', 'ID']) {
      await page.goto(`/ja/talents?branch=${branch.toLowerCase()}`);
      // As the tab shows it, formatted for ja: compared as text with the stat.
      const tabText =
        (await page.getByTestId(`talent-branch-${branch}`).innerText()).match(/\d[\d,]*/)?.[0] ??
        '';
      const tab = Number(tabText.replaceAll(',', ''));

      // Elsewhere than CI, the database may have nobody in this branch.
      if (!process.env.CI && tab === 0) continue;

      await page.goto(`/ja/branches/${branch.toLowerCase()}`);
      const members = await idsIn('branch-members');
      expect(
        members.filter((id) => ended.has(id)),
        'graduated, but a member',
      ).toEqual([]);
      expect(members, `${branch}: the members and the tab on /talents`).toHaveLength(tab);
      await expect(page.getByTestId('branch-stat-members')).toHaveText(tabText);

      const rest = page.getByTestId('branch-ended');
      if ((await rest.count()) === 0) continue;
      const others = await idsIn('branch-ended');
      expect(
        others.filter((id) => !ended.has(id)),
        'active, but in the last list',
      ).toEqual([]);
      await expect(page.getByRole('heading', { name: /卒業・活動終了/ })).toContainText(
        `${others.length}人`,
      );
    }
    // CI seeds everyone, and JP has people who graduated.
    if (process.env.CI) {
      await page.goto('/ja/branches/jp');
      await expect(page.getByTestId('branch-ended')).toBeVisible();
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
