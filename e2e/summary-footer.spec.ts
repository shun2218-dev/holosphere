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

  test('the other language keeps the view of the page', async ({ page }) => {
    await page.goto('/ja/talents?view=collab');
    const english = page.getByRole('contentinfo').getByRole('link', { name: 'English' });
    await expect(english).toHaveAttribute('href', '/en/talents?view=collab');
    await english.click();
    await expect(page).toHaveURL(/\/en\/talents\?view=collab$/);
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

  // The line that says the site is unofficial is in the server's HTML, so it is
  // there without JavaScript (#445).
  test.describe('with JavaScript disabled', () => {
    test.use({ javaScriptEnabled: false });
    for (const [path, text] of [
      ['/ja/talents/pekora', 'HoloSphere はファンが作った非公式サイトです。'],
      ['/ja/tags', 'HoloSphere はファンが作った非公式サイトです。'],
      ['/ja', 'HoloSphere はファンが作った非公式サイトです。'],
      ['/en', 'HoloSphere is an unofficial fan site'],
    ]) {
      test(`${path} says the site is unofficial`, async ({ page }) => {
        await page.goto(path);
        const note = page.getByRole('contentinfo').getByTestId('site-disclaimer');
        await expect(note).toBeVisible();
        await expect(note).toContainText(text);
      });
    }

    // The menu needs a script (#636), so the footer is the way to every section.
    test('every section and the other language can be reached on a phone', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/ja/tags');
      await expect(page.locator('button[aria-haspopup="dialog"]')).toBeHidden();
      const footer = page.getByRole('contentinfo');
      for (const name of ['Music 楽曲', 'Talents タレント', 'Lives ライブ', 'Tags タグ']) {
        await expect(footer.getByRole('link', { name, exact: true })).toBeVisible();
      }
      await expect(footer.getByRole('link', { name: 'English' })).toHaveAttribute(
        'href',
        '/en/tags',
      );
      await footer.getByRole('link', { name: 'Lives ライブ' }).click();
      await expect(page).toHaveURL(/\/ja\/lives$/);
    });
  });

  // The pages with a sentence that #459's guard (streamed-segments.spec) doesn't
  // visit: each streamed part (`<div hidden id="S:n">`) has its own id.
  for (const path of ['/ja/talents/pekora/music', '/en/music/songs', '/ja/branches/jp']) {
    test(`${path} streams each part under its own id`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      const ids = [...html.matchAll(/\bid="(S:[0-9a-f]+)"/g)].map((match) => match[1]);
      expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
    });
  }
});
