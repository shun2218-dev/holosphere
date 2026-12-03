import { expect, test } from '@playwright/test';

/**
 * The page of two talents' streams (#400), against the seeded demo dataset: Marine
 * and Pekora are both in `s-001` (Pekora's), `s-002` (Marine's) and `s-013` (Flare's).
 * Sora and Korone are never in one together.
 */
test.describe('Two talents’ streams (#400)', () => {
  test("lists as many streams as the talent page's count, newest first", async ({ page }) => {
    await page.goto('/en/talents/pekora');
    const tile = page.locator('section#collab').getByTestId('collaborator-marine');
    await expect(tile).toContainText('3 streams');
    await tile.click();

    await expect(page).toHaveURL(/\/en\/talents\/marine\/with\/pekora$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Houshou Marine');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Usada Pekora');
    await expect(page.getByTestId('pair-count')).toContainText('3');
    const rows = page.getByTestId('pair-rows').getByRole('listitem');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toHaveAttribute('data-testid', 'pair-row-s-013');
    await expect(rows.nth(0)).toContainText("Someone else's stream");

    // One filter per channel, each with one stream.
    await page.getByTestId('pair-filter-second').click();
    await expect(page).toHaveURL(/\?host=pekora$/);
    await expect(page.getByTestId('pair-rows').getByRole('listitem')).toHaveCount(1);
    await expect(page.getByTestId('pair-row-s-001')).toBeVisible();
  });

  test('the other order is a 308 to the one URL, with its query', async ({ request, baseURL }) => {
    const res = await request.get('/en/talents/pekora/with/marine?host=marine', {
      maxRedirects: 0,
    });
    expect(res.status()).toBe(308);
    const url = new URL(res.headers().location, baseURL);
    expect(url.pathname + url.search).toBe('/en/talents/marine/with/pekora?host=marine');
  });

  test('two who were never in a stream together get both their pages', async ({ page }) => {
    await page.goto('/ja/talents/korone/with/sora');
    await expect(page.getByTestId('pair-empty')).toContainText(
      '2人が一緒に出た配信はまだありません',
    );
    await expect(page.getByTestId('pair-empty-link-sora')).toHaveAttribute(
      'href',
      '/ja/talents/sora',
    );
    await expect(page.getByTestId('pair-count')).toHaveCount(0);
  });

  // Like the talent page, `notFound()` resolves inside the Suspense boundary: the
  // not-found page and a noindex, not the status line (see music-song-hub.spec.ts).
  for (const path of ['/en/talents/marine/with/nobody', '/en/talents/marine/with/marine']) {
    test(`${path} is not found`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByText('This page could not be found')).toBeVisible();
      await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    });
  }
});
