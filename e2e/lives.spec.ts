import { expect, test } from '@playwright/test';

/** Journeys for the past lives (#503). The lives come from a file, not the database. */
test.describe('Lives', () => {
  test('is reached from the nav, and narrows to a performer and a kind', async ({ page }) => {
    await page.goto('/ja/tags');
    await page.getByTestId('nav-lives').click();
    await expect(page).toHaveURL(/\/ja\/lives$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('ライブ');
    await expect(page.getByTestId('nav-lives')).toHaveAttribute('aria-current', 'page');

    await page.getByTestId('live-performer-input').fill('わため');
    await page.getByTestId('live-performer-watame').click();
    await expect(page).toHaveURL(/\/ja\/lives\?talent=watame$/);
    await expect(page.getByTestId('live-performer-selected')).toContainText('角巻わため');

    await page.getByTestId('live-kind-solo').click();
    await expect(page).toHaveURL(/kind=solo&talent=watame$/);
    await expect(page.getByTestId('live-timeline').getByRole('article')).toHaveCount(3);

    await page.getByTestId('live-performer-clear').click();
    await expect(page).toHaveURL(/\/ja\/lives\?kind=solo$/);
    await expect(page.getByTestId('live-performer-input')).toHaveValue('');
    await page.goBack();
    await expect(page.getByTestId('live-performer-selected')).toBeVisible();
  });

  test('reads a search sent before the page can handle it', async ({ page }) => {
    // Without the site's scripts, Enter sends the form itself.
    await page.route('**/_next/static/**/*.js*', (route) => route.abort());
    await page.goto('/en/lives?kind=fes');
    await page.getByTestId('live-performer-input').fill('watame');
    await page.getByTestId('live-performer-input').press('Enter');
    await expect(page).toHaveURL(/\/en\/lives\?kind=fes&q=watame$/);
    await expect(page.getByTestId('live-performer-input')).toHaveValue('watame');
    await expect(page.getByTestId('live-performer-watame')).toBeVisible();

    await page.unroute('**/_next/static/**/*.js*');
    await page.reload();
    await page.getByTestId('live-performer-watame').click();
    await expect(page).toHaveURL(/kind=fes&talent=watame$/);
  });

  test('takes an edited search out of the address', async ({ page }) => {
    await page.goto('/en/lives?kind=solo&q=watame#lives-2024');
    await expect(page.getByTestId('live-performer-watame')).toBeVisible();
    await expect(async () => {
      await page.getByTestId('live-performer-input').fill('miko');
      await expect(page).toHaveURL(/\/en\/lives\?kind=solo#lives-2024$/, { timeout: 1000 });
    }).toPass();
    await expect(page.getByTestId('live-performer-miko')).toBeVisible();
    await expect(page.getByTestId('live-performer-watame')).toBeHidden();
  });

  test('opens a live from the faces in its row', async ({ page }) => {
    await page.goto('/ja/lives?talent=watame&kind=solo');
    const row = page.getByTestId('live-new-underworld-order');
    // `force`: the link lies over the face, and the click has to land on whatever is there.
    await row.getByTestId('talent-avatar').first().click({ force: true });
    await expect(page).toHaveURL(/\/ja\/lives\/new-underworld-order$/);
  });

  for (const locale of ['ja', 'en']) {
    for (const width of [320, 390, 768, 1280]) {
      test(`fits at ${width}px in ${locale}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}/lives`);
        await expect(page.getByTestId('live-timeline')).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
      });
    }
  }
});
