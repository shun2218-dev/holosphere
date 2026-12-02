import { expect, test } from '@playwright/test';

/** The colours are in the code, not the database. The seed has everyone in the roster. */
test.describe('The official penlight colour', () => {
  for (const [path, line] of [
    ['/ja/talents/irys', '公式ペンライト: ピンク（hololive 7th fes.）'],
    ['/en/talents/irys', 'Official penlight: Pink (hololive 7th fes.)'],
    ['/en/talents/minato-aqua', 'Official penlight: Light pink (hololive 5th fes.)'],
  ]) {
    test(`${path} shows it with its fes.`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByTestId('talent-penlight')).toHaveText(line);
    });
  }

  for (const path of ['/ja/talents/tsukumo-sana', '/en/talents/tsukumo-sana']) {
    test(`${path} has no line, because there is no entry`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByTestId('talent-hero')).toBeVisible();
      await expect(page.getByTestId('talent-penlight')).toHaveCount(0);
    });
  }
});
