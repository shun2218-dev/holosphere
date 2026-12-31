import { expect, test } from '@playwright/test';

/**
 * The page of two talents' streams (#400), against the seeded demo dataset: Marine
 * and Pekora are both in `s-001` (Pekora's), `s-002` (Marine's) and `s-013` (Flare's).
 * Sora and Korone are never in one together.
 *
 * Either order is a page: the first id is whose page you came from. Both name the
 * code-unit order (`marine/with/pekora`) as the canonical URL.
 */
test.describe('Two talents’ streams (#400)', () => {
  test("lists as many streams as the talent page's count, the talent first", async ({ page }) => {
    await page.goto('/en/talents/pekora');
    const tile = page.locator('section#collab').getByTestId('collaborator-marine');
    await expect(tile).toContainText('3 collabs');
    await tile.click();

    await expect(page).toHaveURL(/\/en\/talents\/pekora\/with\/marine$/);
    // Pekora first. The trail is the canonical page's, through Marine (#701).
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /^Usada Pekora.*Houshou Marine$/,
    );
    await expect(page.getByTestId('breadcrumb').getByRole('link').last()).toHaveAttribute(
      'href',
      '/en/talents/marine',
    );
    await expect(page.getByTestId('pair-count')).toContainText('3');
    const rows = page.getByTestId('pair-rows').getByRole('listitem');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toHaveAttribute('data-testid', 'pair-row-s-013');
    // Someone else's channel, by name (#430).
    await expect(page.getByTestId('pair-row-host-s-013')).toHaveText("Shiranui Flare's stream");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/en\/talents\/marine\/with\/pekora$/,
    );

    // Three collabs: the plain list (#425), all of it, with the first day.
    await expect(page.getByTestId('pair-first-day')).toBeVisible();
    await expect(page.getByTestId('pair-all-shown')).toBeVisible();
    await expect(page.getByTestId('pair-sort')).toHaveCount(0);
    await expect(page.getByTestId('pair-filter')).toHaveCount(0);
    // A filter or sort in the URL is ignored for a pair this small.
    await page.goto('/en/talents/pekora/with/marine?host=pekora&sort=oldest');
    await expect(page.getByTestId('pair-rows').getByRole('listitem')).toHaveCount(3);
    await expect(page.getByTestId('pair-rows').getByRole('listitem').nth(0)).toHaveAttribute(
      'data-testid',
      'pair-row-s-013',
    );
  });

  test('the other order is a page of its own, not a redirect, mirrored', async ({
    page,
    request,
  }) => {
    const res = await request.get('/en/talents/marine/with/pekora', { maxRedirects: 0 });
    expect(res.status()).toBe(200);

    await page.goto('/en/talents/marine/with/pekora');
    await expect(page).toHaveURL(/\/en\/talents\/marine\/with\/pekora$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /^Houshou Marine.*Usada Pekora$/,
    );
    await expect(page.getByTestId('breadcrumb').getByRole('link').last()).toHaveAttribute(
      'href',
      '/en/talents/marine',
    );
    await expect(page.getByTestId('pair-rows').getByRole('listitem')).toHaveCount(3);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/en\/talents\/marine\/with\/pekora$/,
    );
  });

  test('two who were never in a stream together get both their pages', async ({ page }) => {
    await page.goto('/ja/talents/sora/with/korone');
    await expect(page.getByTestId('pair-empty')).toContainText(
      '取り込んだ動画には、2人が一緒に出た動画はありません',
    );
    await expect(page.getByTestId('pair-empty-imported')).toContainText('取り込み済み。');
    await expect(page.getByTestId('pair-empty-link-sora')).toHaveAttribute(
      'href',
      '/ja/talents/sora',
    );
    await expect(page.getByTestId('pair-count')).toHaveCount(0);
  });

  // The page checks both ids before it streams, so this is a real 404 (#284).
  for (const path of ['/en/talents/marine/with/nobody', '/en/talents/marine/with/marine']) {
    test(`${path} is not found`, async ({ page, request }) => {
      expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(404);
      await page.goto(path);
      await expect(page.getByText('This page could not be found')).toBeVisible();
      await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    });
  }

  // Next keeps a page you leave in the document, hidden: the gradient must go with it,
  // and come back with it (talent-theme.spec.ts does the same for one talent's colours).
  test('the gradient goes away on other pages, and comes back with the page', async ({ page }) => {
    const gradient = () =>
      page.evaluate(() => getComputedStyle(document.documentElement, '::before').backgroundImage);

    await page.goto('/en/talents/pekora/with/marine');
    await expect.poll(gradient).toContain('linear-gradient');

    await page.getByTestId('nav-talents').click();
    await expect(page).toHaveURL(/\/en\/talents$/);
    await expect.poll(gradient).not.toContain('linear-gradient');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(11, 18, 38)');

    await page.goBack();
    await expect(page).toHaveURL(/\/en\/talents\/pekora\/with\/marine$/);
    await expect(page.getByTestId('talent-pair')).toBeVisible();
    await expect.poll(gradient).toContain('linear-gradient');
  });
});
