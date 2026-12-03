import { expect, test } from '@playwright/test';

test.describe('Talent Detail — the frame (#385)', () => {
  test('a talent with videos gets the table of contents, the summary and the sections', async ({
    page,
  }) => {
    // Drill in from the leaderboard's top talent — guaranteed to have hosted
    // streams, so the sections render.
    await page.goto('/en/analytics');
    const link = page.getByTestId(/^leaderboard-link-/).first();
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Desktop Chrome (1280px) is `lg`: the summary column, not the phone's numbers.
    await expect(page.getByTestId('talent-summary')).toBeVisible();
    await expect(page.getByTestId('talent-stat-row')).toBeHidden();
    await expect(page.getByTestId('talent-data-note')).toContainText('Videos imported up to');
    // The old boxes are gone.
    await expect(page.getByTestId(/^stat-/)).toHaveCount(0);

    // Every link in the table of contents goes to a section on the page.
    const toc = page.getByTestId('talent-toc');
    await expect(toc).toBeVisible();
    const hrefs = await toc
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      await expect(page.locator(`section${href}`)).toHaveCount(1);
    }

    // `talent_growth` is empty in CI: no views section, and a dash for the number.
    await expect(toc.getByRole('link', { name: 'Views' })).toHaveCount(0);
    await expect(page.locator('section#views')).toHaveCount(0);
    await expect(page.getByTestId('talent-summary').getByRole('definition').first()).toHaveText(
      '—',
    );

    // The seeded DB carries no milestones or replay, so these show their empty states
    // — but the components themselves render, under 盛り上がった動画.
    const moments = page.locator('section#moments');
    await expect(moments.getByTestId('trophy-case')).toBeVisible();
    await expect(moments.getByTestId('resonance-replay')).toBeVisible();
    await expect(moments.getByTestId('resonance-replay-empty')).toBeVisible();

    // Following a link moves to its section, clear of the sticky table of contents.
    await toc.getByRole('link', { name: 'Big moments' }).click();
    await expect(page).toHaveURL(/#moments$/);
    const tocBox = await toc.boundingBox();
    const sectionBox = await moments.boundingBox();
    expect(tocBox && sectionBox && sectionBox.y >= tocBox.y + tocBox.height - 1).toBe(true);
  });

  test('a talent with no videos gets the empty state, not zeros', async ({ page }) => {
    await page.goto('/ja/talents/hyakuto-kyoko');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('百灯キョーコ');
    await expect(page.getByRole('heading', { name: '動画はまだ集計していません' })).toBeVisible();
    await expect(page.getByTestId('talent-toc')).toHaveCount(0);
    await expect(page.getByTestId('talent-summary')).toHaveCount(0);
    await expect(page.getByTestId('talent-celebration')).toContainText('次のお祝い');
    // The others in her unit.
    await expect(page.getByTestId('talent-mate-suzuna-tsuzuri')).toBeVisible();
    await expect(page.getByTestId('talent-mate-hyakuto-kyoko')).toHaveCount(0);
  });
});
