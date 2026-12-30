import { expect, test } from '@playwright/test';

/**
 * Guards for issue #674: every page preloaded some 200 files of the Japanese font. They
 * filled the browser's one connection to the site, and the next page never came.
 */

const ROUTES = ['/ja', '/en', '/ja/music', '/ja/talents/pekora', '/ja/lives', '/en/branches/jp'];

/** Only the letters of a section's title (`SectionTitle`). */
const MOST_PRELOADS = 1;
/** Japanese pages use a few dozen parts of the font. All of them would be over 300. */
const MOST_FILES = 120;

test.describe('Font files (#674)', () => {
  for (const route of ROUTES) {
    test(`${route}: preloads no part of the Japanese font`, async ({ request }) => {
      const response = await request.get(route);
      expect(response.status()).toBe(200);
      const inHtml = (await response.text()).match(/<link[^>]+as="font"/g) ?? [];
      const inHeader = (response.headers().link ?? '').match(/as="?font/g) ?? [];
      expect(inHtml.length).toBeLessThanOrEqual(MOST_PRELOADS);
      expect(inHeader.length).toBeLessThanOrEqual(MOST_PRELOADS);
    });
  }

  test('a page loads only the parts of the font that its text needs', async ({ page }) => {
    const files = new Set<string>();
    page.on('request', (request) => {
      if (request.resourceType() === 'font') files.add(request.url());
    });
    await page.goto('/ja/talents/pekora');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(files.size).toBeGreaterThan(0);
    expect(files.size).toBeLessThan(MOST_FILES);
  });
});
