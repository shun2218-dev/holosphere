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
    // The form's own GET, as when Enter is pressed before hydration.
    await page.goto('/en/lives?kind=fes&q=watame');
    await expect(page.getByTestId('live-performer-input')).toHaveValue('watame');
    await page.getByTestId('live-performer-watame').click();
    await expect(page).toHaveURL(/kind=fes&talent=watame$/);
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
