import { expect, test } from '@playwright/test';

/** One size and one focus look for the search fields (#632). */
const FIELDS = [
  ['/ja', 'music-search-input'],
  ['/ja/music', 'music-search-input'],
  ['/ja/talents', 'talent-search-input'],
  ['/ja/talents?view=collab', 'collab-picker-input'],
  ['/ja/lives', 'live-performer-input'],
] as const;

for (const [width, text, height] of [
  [1280, '28px', 64],
  [390, '20px', 54],
] as const) {
  test.describe(`search fields at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } });

    for (const [path, id] of FIELDS) {
      test(`${path} has the shared size, and a thicker line while typing`, async ({ page }) => {
        await page.goto(path);
        const field = page.getByTestId(id);
        const form = page.getByRole('search').filter({ has: field });
        await expect(field).toHaveCSS('font-size', text);
        const before = await form.boundingBox();
        expect(before?.height).toBe(height);
        const button = await form.getByRole('button', { name: '検索', exact: true }).boundingBox();
        expect(button?.height).toBe(44);

        await expect(form).toHaveCSS('box-shadow', 'none');
        await field.click();
        await expect(form).toHaveCSS('box-shadow', /0px 3px 0px 0px/);
        expect(await form.boundingBox()).toEqual(before);
      });
    }

    test('the chosen performer is as tall as the field', async ({ page }) => {
      await page.goto('/ja/lives?talent=watame');
      const box = await page.getByTestId('live-performer-selected').boundingBox();
      expect(box?.height).toBe(height);
    });
  });
}
