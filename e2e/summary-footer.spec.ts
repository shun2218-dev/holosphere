import { expect, test } from '@playwright/test';

/**
 * #445: every page says the site is unofficial in its footer, and the main pages have
 * a short summary under their heading. The unit tests check the summaries' numbers
 * against the page; here they only have to be on the real pages.
 */
test.describe('Footer and summaries', () => {
  for (const [lang, text] of [
    ['ja', 'HoloSphere はファンが作った非公式サイトです。'],
    ['en', 'HoloSphere is an unofficial fan site'],
  ]) {
    for (const path of ['', '/music', '/talents/pekora', '/tags']) {
      test(`/${lang}${path} says the site is unofficial`, async ({ page }) => {
        await page.goto(`/${lang}${path}`);
        await expect(page.getByRole('contentinfo').getByTestId('site-disclaimer')).toContainText(
          text,
        );
      });
    }
  }

  test('the footer switches to the same page in the other language', async ({ page }) => {
    await page.goto('/ja/talents/pekora');
    await page.getByRole('contentinfo').getByRole('link', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/en\/talents\/pekora$/);
  });

  test('a talent, a branch and the home page have their summary', async ({ page }) => {
    await page.goto('/ja/talents/pekora');
    await expect(page.getByTestId('talent-intro')).toContainText('デビューしました。');
    await expect(page.getByTestId('talent-branch-link')).toHaveAttribute('href', '/ja/branches/jp');

    await page.goto('/ja/branches/jp');
    await expect(page.getByTestId('branch-summary')).toContainText(
      '人のタレントが活動しています。',
    );

    await page.goto('/en');
    await expect(page.getByTestId('home-summary')).toContainText(
      'songs hololive talents have sung',
    );
  });
});
