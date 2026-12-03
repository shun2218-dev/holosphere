import { expect, test } from '@playwright/test';

test.describe('Talent Detail — the frame (#385)', () => {
  test('a talent with videos gets the table of contents, the summary and the sections', async ({
    page,
  }) => {
    // Seeded: Pekora hosts a Minecraft collab with Marine, Noel and Flare (`s-001`).
    await page.goto('/en/talents/pekora');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Desktop Chrome (1280px) is `lg`: the summary column, not the phone's numbers.
    const summary = page.getByTestId('talent-summary');
    await expect(summary).toBeVisible();
    await expect(page.getByTestId('talent-stat-row')).toBeHidden();
    await expect(page.getByTestId('talent-data-note')).toContainText('Videos imported up to');
    await expect(summary.getByTestId('summary-collaborator-marine')).toBeVisible();
    // `talent_growth` is empty in CI: the number is a dash.
    await expect(summary.getByRole('definition').first()).toHaveText('—');
    // The old boxes are gone.
    await expect(page.getByTestId(/^stat-/)).toHaveCount(0);

    // The sections a talent with this seed always has, each linked from the table of
    // contents. Named, so the test fails if a section and its link disappear together.
    const toc = page.getByTestId('talent-toc');
    for (const [id, label] of [
      ['views', 'Views'],
      ['moments', 'Big moments'],
      ['recent', 'Recent videos'],
      ['games', 'Games'],
      ['collab', 'Collabs'],
    ]) {
      await expect(toc.getByRole('link', { name: label })).toHaveAttribute('href', `#${id}`);
      await expect(page.locator(`section#${id}`)).toHaveCount(1);
    }
    // No songs in the seed: no songs section and no link to it.
    await expect(toc.getByRole('link', { name: 'Songs' })).toHaveCount(0);
    await expect(page.locator('section#songs')).toHaveCount(0);

    // The views section shows its empty state until the rollup has points.
    await expect(page.locator('section#views').getByTestId('growth-trend-empty')).toBeVisible();
    // The seeded DB carries no milestones or replay: empty states, but they render.
    const moments = page.locator('section#moments');
    await expect(moments.getByTestId('trophy-case')).toBeVisible();
    await expect(moments.getByTestId('resonance-replay-empty')).toBeVisible();
    await expect(page.locator('section#games').getByTestId('top-game-minecraft')).toBeVisible();

    // Scrolled down, the table of contents stays at the top of the window.
    await page.mouse.wheel(0, 3000);
    await expect
      .poll(async () => (await toc.boundingBox())?.y ?? Number.NaN)
      .toBeLessThanOrEqual(1);
    await expect(toc).toBeInViewport();

    // Following a link puts its section just under the table of contents.
    await toc.getByRole('link', { name: 'Collabs' }).click();
    await expect(page).toHaveURL(/#collab$/);
    const collab = page.locator('section#collab');
    await expect(collab).toBeInViewport();
    const tocBox = await toc.boundingBox();
    const sectionBox = await collab.boundingBox();
    expect(tocBox).not.toBeNull();
    expect(sectionBox).not.toBeNull();
    if (tocBox && sectionBox) {
      expect(sectionBox.y).toBeGreaterThanOrEqual(tocBox.y + tocBox.height - 1);
    }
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
