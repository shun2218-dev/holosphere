import { expect, type Page, test } from '@playwright/test';

/**
 * A talent's page is in their own colours, and nowhere else is. Next keeps pages
 * you leave in the document, hidden, so leftover colours only show up in real
 * client-side navigation. The seed has these talents and one stream each, with
 * no music, so pages with songs are covered by stories.
 */
const SITE = 'rgb(143, 227, 255)';
const MIKO = 'rgb(255, 143, 223)';
const SORA = 'rgb(119, 165, 254)';

const navColour = (page: Page) => expect(page.getByTestId('nav-talents'));
const onTalents = (page: Page) => expect(page).toHaveURL(/\/en\/talents$/);
test.describe("A talent's colours", () => {
  test('the page, its music view and the nav use them', async ({ page }) => {
    await page.goto('/en/talents/miko');
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toHaveText('Sakura Miko');
    await expect(title).toHaveCSS('color', MIKO);
    await navColour(page).toHaveCSS('color', MIKO);
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(51, 30, 57)');

    // One stream: no direction or song lists, and no songs button.
    await expect(page.getByTestId('talent-direction')).toHaveCount(0);
    await expect(page.getByTestId('top-songs')).toHaveCount(0);
    await expect(page.getByTestId('talent-songs-link')).toHaveCount(0);

    await page.goto('/en/talents/miko/music');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('color', MIKO);
    await navColour(page).toHaveCSS('color', MIKO);
  });

  test('go away on other pages, and come back with the page', async ({ page }) => {
    await page.goto('/en/talents/miko');
    await navColour(page).toHaveCSS('color', MIKO);

    await page.getByTestId('nav-talents').click();
    await onTalents(page);
    await navColour(page).toHaveCSS('color', SITE);
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(11, 18, 38)');

    await page.goBack();
    await expect(page).toHaveURL(/\/en\/talents\/miko$/);
    await navColour(page).toHaveCSS('color', MIKO);

    // A plain link to a page that isn't about talents.
    await page.getByTestId('nav-music').click();
    await expect(page).toHaveURL(/\/en\/music$/);
    await expect(page.getByTestId('nav-music')).toHaveCSS('color', SITE);
  });

  test("another talent's page has only its own", async ({ page }) => {
    await page.goto('/en/talents/miko');
    await navColour(page).toHaveCSS('color', MIKO);
    await page.getByTestId('nav-talents').click();
    await onTalents(page);

    // A link, not the search form: that would load the page afresh.
    await page.getByTestId('talent-card-link-sora').click();
    await expect(page).toHaveURL(/\/en\/talents\/sora$/);
    await navColour(page).toHaveCSS('color', SORA);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('color', SORA);

    await page.goBack();
    await onTalents(page);
    await navColour(page).toHaveCSS('color', SITE);
    await page.goBack();
    await expect(page).toHaveURL(/\/en\/talents\/miko$/);
    await navColour(page).toHaveCSS('color', MIKO);
  });
});
