import { expect, test } from '@playwright/test';

/**
 * Journeys for the tag overview `/tags` (issues #257 and #329).
 *
 * The seed has no view counts, so the tag list is empty in CI. Its links, long names
 * and layout are in the `EngagementByTag` stories, and opening a link for each kind of
 * tag name is in `tag-view.spec.ts`. All the seed's streams are from one month, so the
 * chart has enough points only by week.
 */
test.describe('Tag overview', () => {
  test('renders the tag list and the chart', async ({ page }) => {
    await page.goto('/en/tags');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tags');
    await expect(page.getByTestId('tags-category-trends')).toBeVisible();

    const list = page.getByTestId('engagement-by-tag');
    await expect(list).toBeVisible();
    const links = list.getByRole('link');
    if ((await links.count()) === 0) {
      await expect(page.getByTestId('engagement-empty')).toBeVisible();
    } else {
      const href = await links.first().getAttribute('href');
      expect(href).toMatch(/^\/en\/tags\/./);
      await links.first().click();
      await expect(page.getByTestId('tag-summary')).toBeVisible();
      await expect(page.getByTestId('back-to-tags')).toHaveAttribute('href', '/en/tags');
    }
  });

  test('gives each point’s numbers to the keyboard', async ({ page }) => {
    await page.goto('/ja/tags');
    const week = page.getByTestId('trends-granularity-week');
    await week.click();
    await expect(week).toHaveAttribute('aria-pressed', 'true');

    const slider = page.getByRole('slider', { name: 'グラフの時点' });
    await slider.focus();
    const details = page.getByTestId('trends-tooltip');
    await expect(details).toBeVisible();
    const newest = await slider.getAttribute('aria-valuetext');
    await page.keyboard.press('ArrowLeft');
    await expect(slider).not.toHaveAttribute('aria-valuetext', newest ?? '');
    await expect(details).toContainText('合計');
    await page.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
  });

  test('gives them to a tap, which the next one moves', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto('/en/tags');
    await page.getByTestId('trends-granularity-week').tap();
    const overlay = page.getByTestId('trends-overlay');
    const details = page.getByTestId('trends-tooltip');
    const box = await overlay.boundingBox();
    if (!box) throw new Error('The chart has no size');

    await overlay.tap({ position: { x: 2, y: box.height / 2 } });
    await expect(details).toBeVisible();
    const first = await details.innerText();
    await overlay.tap({ position: { x: box.width - 2, y: box.height / 2 } });
    await expect(details).not.toHaveText(first, { useInnerText: true });
    await page.getByRole('heading', { level: 1 }).tap();
    await expect(details).toHaveCount(0);
    await context.close();
  });

  for (const locale of ['ja', 'en']) {
    for (const width of [320, 390, 1280]) {
      test(`fits at ${width}px in ${locale}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}/tags`);
        for (const period of ['week', 'month', 'year']) {
          const button = page.getByTestId(`trends-granularity-${period}`);
          await button.click();
          await expect(button).toHaveAttribute('aria-pressed', 'true');
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          ).toBeLessThanOrEqual(0);
        }
        const targets = page.locator('main a, main button');
        for (const box of await targets.evaluateAll((elements) =>
          elements.map((element) => element.getBoundingClientRect().toJSON()),
        )) {
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(44);
        }
      });
    }
  }
});
