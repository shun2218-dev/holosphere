import { expect, type Page, test } from '@playwright/test';

/**
 * A talent's page is in their own colours, and nowhere else is. Next keeps pages
 * you leave in the document, hidden, so leftover colours only show up in real
 * client-side navigation. The seed has these talents and one stream each, with
 * no music, so pages with songs are covered by stories.
 */
const SITE = 'rgb(143, 227, 255)';
const MIKO = 'rgb(255, 156, 180)';
const SORA = 'rgb(120, 163, 255)';

const navColour = (page: Page) => expect(page.getByTestId('nav-talents'));
const onTalents = (page: Page) => expect(page).toHaveURL(/\/en\/talents$/);
test.describe("A talent's colours", () => {
  test('the page, its music view and the nav use them', async ({ page }) => {
    await page.goto('/en/talents/miko');
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toHaveText('Sakura Miko');
    await expect(title).toHaveCSS('color', MIKO);
    await navColour(page).toHaveCSS('color', MIKO);
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(50, 33, 48)');

    // One stream: the direction and the songs say that they are empty (#529), and no songs
    // button.
    await expect(page.getByTestId('talent-direction-empty')).toBeVisible();
    await expect(page.getByTestId('talent-karaoke-empty')).toBeVisible();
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
    await page.getByTestId('talent-card-sora').click();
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

  // The page is shown but React hasn't hydrated it yet, and someone leaves through
  // the nav (#305). A slow CPU makes that window long enough to hit.
  test('go away when the page is left before it has hydrated', async ({ page }) => {
    // The CPU runs 20 times slower, and it may take three tries.
    test.slow();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });

    // The page's colours come in the server's HTML; React gives the `<style>` a
    // `media` when it hydrates it. React marks the nav link as hydrated with its props.
    let leftEarly = false;
    for (let attempt = 0; attempt < 3 && !leftEarly; attempt++) {
      await page.goto('/en/talents/miko', { waitUntil: 'commit' });
      leftEarly = await page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const tick = () => {
              const link = document.querySelector<HTMLElement>('[data-testid="nav-music"]');
              const style = document.querySelector('style[data-testid="talent-theme"]');
              if (
                link &&
                style &&
                Object.keys(link).some((key) => key.startsWith('__reactProps'))
              ) {
                resolve(!style.hasAttribute('media'));
                link.click();
                return;
              }
              requestAnimationFrame(tick);
            };
            tick();
          }),
      );
    }
    // Without leaving early, this checks nothing.
    expect(leftEarly).toBe(true);

    // Every frame on the music page, until well after the talent page has hydrated.
    const accents = await page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const seen: string[] = [];
          let start: number | null = null;
          const tick = (now: number) => {
            if (location.pathname === '/en/music') {
              start ??= now;
              seen.push(
                getComputedStyle(document.documentElement).getPropertyValue('--hs-accent').trim(),
              );
            }
            if (start === null || now - start < 4000) requestAnimationFrame(tick);
            else resolve(seen);
          };
          requestAnimationFrame(tick);
        }),
    );
    expect(accents.length).toBeGreaterThan(0);
    expect(
      accents.filter((accent) => accent.toLowerCase() === '#ff9cb4').length,
      'frames in her colours',
    ).toBe(0);
    await expect(page.getByTestId('nav-music')).toHaveCSS('color', SITE);

    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.goBack();
    await expect(page).toHaveURL(/\/en\/talents\/miko$/);
    await navColour(page).toHaveCSS('color', MIKO);
  });
});
