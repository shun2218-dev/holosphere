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

    // The seed may have no songs, and then the home page has no sentence.
    await page.goto('/en');
    const home = page.getByTestId('home-summary');
    if ((await home.count()) > 0) {
      await expect(home).toContainText('songs hololive talents have sung');
    }
  });

  // React gives each streamed part an id (`<div hidden id="S:3">`). When the
  // prerendered shell and the streamed rest used the same one, pages showed their
  // content twice and the nav stayed hidden without JavaScript (#445).
  for (const path of ['/en', '/en/music', '/ja/talents?branch=jp', '/ja/talents/pekora']) {
    test(`${path} streams each part under its own id`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      const ids = [...html.matchAll(/<div hidden id="(S:\d+)"/g)].map((match) => match[1]);
      expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
    });
  }

  test.describe('with JavaScript disabled', () => {
    test.use({ javaScriptEnabled: false });
    test('the nav is shown on a page with streamed parts', async ({ page }) => {
      await page.goto('/ja/talents?branch=jp');
      await expect(page.getByTestId('nav-music')).toBeVisible();
    });
  });
});
