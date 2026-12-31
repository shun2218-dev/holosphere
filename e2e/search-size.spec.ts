import { expect, type Locator, type Page, test } from '@playwright/test';

import { SEARCH_BOX, SEARCH_INPUT_BOXED } from '../src/components/ui/search-line';

/** One size and one focus look for the search fields (#632). */
const FIELDS = [
  ['/ja', 'music-search-input'],
  ['/ja/music', 'music-search-input'],
  ['/ja/talents', 'talent-search-input'],
  ['/ja/talents?view=collab', 'collab-picker-input'],
  ['/ja/lives', 'live-performer-input'],
] as const;

type Point = readonly [x: number, y: number];

const boxOf = async (one: Locator) => {
  const box = await one.boundingBox();
  if (!box) throw new Error('not on the page');
  return box;
};

/** What is really painted at these points, which a computed style can't tell. */
async function painted(page: Page, points: readonly Point[]): Promise<string[]> {
  const shot = (await page.screenshot()).toString('base64');
  return page.evaluate(
    async ({ shot, points }) => {
      const bytes = Uint8Array.from(atob(shot), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
      context.drawImage(bitmap, 0, 0);
      return points.map(([x, y]) => {
        const [r, g, b] = context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
        return `rgb(${r}, ${g}, ${b})`;
      });
    },
    { shot, points },
  );
}

/** Points along all four sides, `inset` px inside the edge. */
async function sides(one: Locator, inset: number): Promise<Point[]> {
  const { x, y, width, height } = await boxOf(one);
  return [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((share): Point[] => [
    [x + width * share, y + inset],
    [x + width * share, y + height - inset],
    [x + inset, y + height * share],
    [x + width - inset, y + height * share],
  ]);
}

function contrast(one: string, other: string): number {
  const [light, dark] = [one, other]
    .map((colour) => {
      const [r, g, b] = (colour.match(/\d+/g) ?? []).map((part) => {
        const share = Number(part) / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    })
    .sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Focusing the field changes every point by at least 3:1. Not one exact colour: the forced
 * one lets a little of the backdrop through.
 */
async function expectRing(page: Page, field: Locator, points: readonly Point[]) {
  const before = await painted(page, points);
  await field.click();
  await expect(field).toBeFocused();
  const after = await painted(page, points);
  for (const [i, colour] of after.entries()) {
    expect(contrast(before[i], colour), `${before[i]} to ${colour}`).toBeGreaterThanOrEqual(3);
  }
}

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
        // The middle of the extra 3px, from one end of the line to the other.
        const { x, y, width: long, height: tall } = await boxOf(form);
        const extra = [1, long * 0.25, long * 0.5, long * 0.75, long - 1].map(
          (along): Point => [x + along, y + tall + 1.5],
        );
        const accent = await form.evaluate((el) => getComputedStyle(el).borderBottomColor);
        expect(await painted(page, extra)).not.toContain(accent);
        await field.click();
        await expect(form).toHaveCSS('box-shadow', /0px 3px 0px 0px/);
        expect(await form.boundingBox()).toEqual(before);
        expect(await painted(page, extra)).toEqual(extra.map(() => accent));
      });

      test(`${path} shows the focus in forced colours`, async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active' });
        await page.goto(path);
        const field = page.getByTestId(id);
        await expect(field).toBeVisible();
        await expectRing(page, field, await sides(field, 1));
      });
    }

    test('the chosen performer is as tall as the field', async ({ page }) => {
      await page.goto('/ja/lives?talent=watame');
      const performer = page.getByTestId('live-performer-selected');
      // The page can finish loading a moment before this part of it is shown.
      await expect(performer).toBeVisible();
      expect((await boxOf(performer)).height).toBe(height);
    });
  });
}

/**
 * The small box of a talent's song list. CI's data has no songs, so no page there shows it:
 * its classes are put on another search field.
 */
for (const forcedColors of ['none', 'active'] as const) {
  test(`the small box shows the focus all the way round (forced colours: ${forcedColors})`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors });
    await page.goto('/ja/talents');
    const field = page.getByTestId('talent-search-input');
    const form = page.getByTestId('talent-search-form');
    await expect(field).toBeVisible();
    await form.evaluate((el, name) => {
      el.setAttribute('class', name);
    }, SEARCH_BOX);
    await field.evaluate((el, name) => {
      el.setAttribute('class', name);
    }, `min-w-0 flex-1 appearance-none bg-transparent ${SEARCH_INPUT_BOXED}`);
    // The half of the 2px ring outside the border: forced colours draw both in black.
    await expectRing(page, field, await sides(form, -0.5));
  });
}
