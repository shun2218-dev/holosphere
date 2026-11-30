import { expect, type Page, test } from '@playwright/test';

import { TALENT_PICTURES } from '../src/data/talent-pictures';

/**
 * Smoke journeys for the `/talents` directory (epic #222, issue #224). Like the
 * music suite, e2e stays a thin smoke layer — the exhaustive matrix lives in
 * Vitest (`src/domain/talent-directory.test.ts`, `talent-url.test.ts`) and the
 * Storybook play tests.
 *
 * Data-independence: CI seeds the demo dataset, so the roster size differs from
 * a local run against restored production data. Every assertion here holds in
 * both worlds: structural checks accept results-or-empty, and anything that
 * depends on *which* talents exist stays in unit/story tests.
 *
 * The URL holds the search and the branch (a GET form and `<Link>`s), so each
 * interaction is proven by the URL it produces.
 */

type File = 'maxres' | 'sd' | 'hq';
type Answer = 'ok' | 'grey' | 'blocked';

const svg = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`;

/** Answers for every video, and returns what was requested. */
async function servePictures(page: Page, answers: Record<File, Answer>) {
  const requests: string[] = [];
  await page.route('https://i.ytimg.com/**', async (route) => {
    const url = route.request().url();
    const file = (/(maxres|sd|hq)default/.exec(url)?.[1] ?? null) as File | null;
    if (!file) return route.abort();
    requests.push(url);
    if (answers[file] === 'blocked') return route.abort();
    const [width, height] =
      answers[file] === 'grey' ? [120, 90] : file === 'maxres' ? [1280, 720] : [640, 480];
    return route.fulfill({
      status: answers[file] === 'grey' ? 404 : 200,
      contentType: 'image/svg+xml',
      body: svg(width, height),
    });
  });
  return requests;
}

const ALL_OK: Record<File, Answer> = { maxres: 'ok', sd: 'ok', hq: 'ok' };

test.describe('Talents directory', () => {
  test('renders the heading, search form, branches and pictures', async ({ page }) => {
    // Without YouTube, every early picture would soon become a colour panel.
    await servePictures(page, ALL_OK);
    await page.goto('/en/talents');

    await expect(page.getByRole('heading', { name: 'Talents', level: 1 })).toBeAttached();
    await expect(page.getByTestId('talent-search-form')).toBeVisible();
    await expect(page.getByTestId('talent-branch-all')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('talent-directory-note')).toBeVisible();

    // One card each: "All" counts the same people as the list.
    const cards = page.getByTestId(/^talent-card-/);
    await expect(page.getByTestId('talent-branch-all')).toHaveText(`All ${await cards.count()}`);

    // Only the first two rows load early, straight from YouTube.
    const images = page.locator('main ul img');
    const eager = await images.evaluateAll(
      (all) => all.filter((img) => (img as HTMLImageElement).loading === 'eager').length,
    );
    expect(eager).toBeGreaterThan(0);
    expect(eager).toBeLessThanOrEqual(12);
    const urls = await images.evaluateAll((all) => all.map((img) => img.getAttribute('src') ?? ''));
    expect(urls.filter((url) => !url.startsWith('https://i.ytimg.com/'))).toEqual([]);
  });

  test('a branch chip filters via the URL and toggles back off', async ({ page }) => {
    await page.goto('/en/talents');

    await page.getByTestId('talent-branch-JP').click();
    await expect(page).toHaveURL(/\/en\/talents\?branch=jp$/);
    await expect(page.getByTestId('talent-branch-JP')).toHaveAttribute('aria-current', 'true');

    // Selecting the active chip again clears the branch.
    await page.getByTestId('talent-branch-JP').click();
    await expect(page).toHaveURL(/\/en\/talents$/);
  });

  test('a query nothing matches shows the empty state, not a broken grid', async ({ page }) => {
    await page.goto('/en/talents?q=zzz-no-such-talent-e2e');

    await expect(page.getByTestId('talent-directory-empty')).toBeVisible();
    await expect(page.getByTestId('talent-clear-filters')).toBeVisible();
  });

  test('the nav reaches the directory and a card links into the talent page', async ({ page }) => {
    await page.goto('/en');
    await page.getByTestId('nav-talents').click();
    await expect(page).toHaveURL(/\/en\/talents$/);

    const card = page.getByTestId(/^talent-card-/).first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(page).toHaveURL(/\/en\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('the view links open the collaboration map and the activity view', async ({ page }) => {
    for (const view of ['collab', 'activity']) {
      await page.goto('/ja/talents');
      await page.getByTestId(`talent-view-${view}`).click();
      await expect(page).toHaveURL(new RegExp(`/ja/talents\\?view=${view}$`));
      await expect(page.getByTestId(`talent-view-${view}`)).toHaveAttribute('aria-current', 'true');
    }
  });

  for (const width of [320, 360, 390, 820, 1024, 1280]) {
    test(`fits the screen at ${width}px, with targets of at least 44px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const lang of ['ja', 'en']) {
        await page.goto(`/${lang}/talents`);
        const card = page.getByTestId(/^talent-card-/).first();
        await expect(card).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        const columns = await page
          .locator('main section ul')
          .first()
          .evaluate((ul) => getComputedStyle(ul).gridTemplateColumns.split(' ').length);
        expect(columns).toBe(width < 640 ? 3 : width < 1024 ? 4 : 6);

        const targets = page.locator(
          '[data-testid="talent-view-switch"] a, [data-testid^="talent-branch-"], [data-testid="talent-search-form"] button',
        );
        for (const box of await targets.evaluateAll((all) =>
          all.map((el) => el.getBoundingClientRect().toJSON()),
        )) {
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
      }
    });
  }
});

/**
 * Only a real browser chooses a file, so these replace YouTube's host. They follow
 * the first picture, which always loads early.
 */
test.describe('Talents directory pictures', () => {
  const PHONE = { width: 390, height: 844 };
  const PC = { width: 1280, height: 800 };
  /** Time for late or repeated requests. The network being idle once doesn't rule them out. */
  const settle = (page: Page) => page.waitForTimeout(1000);

  const firstCard = (page: Page) => page.getByTestId(/^talent-card-/).first();
  const shown = (page: Page) =>
    firstCard(page)
      .locator('img')
      .evaluate((img: HTMLImageElement) =>
        img.complete && img.naturalWidth > 120
          ? /(maxres|sd|hq)default/.exec(img.currentSrc)?.[1]
          : 'none',
      );
  const count = (requests: string[], file: File) =>
    requests.filter((url) => url.includes(`${file}default`)).length;

  for (const [size, file, others] of [
    [PHONE, 'sd', ['maxres', 'hq']],
    [{ width: 639, height: 844 }, 'sd', ['maxres', 'hq']],
    [{ width: 640, height: 844 }, 'maxres', ['sd', 'hq']],
    [PC, 'maxres', ['sd', 'hq']],
  ] as const) {
    test(`at ${size.width}px only ${file} is downloaded, once for each picture`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      const requests = await servePictures(page, { maxres: 'ok', sd: 'ok', hq: 'ok' });
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe(file);
      await page.getByTestId('talent-directory-note').scrollIntoViewIfNeeded();
      await settle(page);

      expect(count(requests, file)).toBe(new Set(requests).size);
      for (const other of others) expect(count(requests, other)).toBe(0);
    });
  }

  test('each width keeps its own file when the window is resized', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await servePictures(page, { maxres: 'ok', sd: 'ok', hq: 'ok' });
    await page.goto('/en/talents');
    await expect.poll(() => shown(page)).toBe('sd');
    await page.setViewportSize(PC);
    await expect.poll(() => shown(page)).toBe('maxres');
    await page.setViewportSize(PHONE);
    await expect.poll(() => shown(page)).toBe('sd');
  });

  test('a grey file is replaced when the width changed on another page', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await servePictures(page, { maxres: 'grey', sd: 'ok', hq: 'ok' });
    await page.goto('/en/talents');
    await expect.poll(() => shown(page)).toBe('sd');

    // Next keeps the list, hidden, while another page is open.
    await firstCard(page).click();
    await expect(page).toHaveURL(/\/en\/talents\/[^/?]+$/);
    await expect(firstCard(page)).toBeHidden();
    await page.setViewportSize(PC);
    await settle(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/en\/talents$/);
    await expect(firstCard(page)).toBeVisible();
    await settle(page);
    await expect.poll(() => shown(page)).toBe('sd');
  });

  for (const broken of ['grey', 'blocked'] as const) {
    test(`a ${broken} largest file falls back, at first or after a resize`, async ({ page }) => {
      const requests = await servePictures(page, { maxres: broken, sd: 'ok', hq: 'ok' });
      await page.setViewportSize(PHONE);
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe('sd');
      await page.setViewportSize(PC);
      await expect.poll(() => count(requests, 'maxres')).toBeGreaterThan(0);
      await expect.poll(() => shown(page)).toBe('sd');

      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe('sd');
      await page.setViewportSize(PHONE);
      await expect.poll(() => shown(page)).toBe('sd');
    });

    test(`a ${broken} phone file falls back, at first or after a resize`, async ({ page }) => {
      const requests = await servePictures(page, { maxres: 'ok', sd: broken, hq: 'ok' });
      await page.setViewportSize(PHONE);
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe('hq');
      await page.setViewportSize(PC);
      await expect.poll(() => shown(page)).toBe('maxres');
      await page.setViewportSize(PHONE);
      await expect.poll(() => shown(page)).toBe('hq');

      requests.length = 0;
      await page.setViewportSize(PC);
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe('maxres');
      await page.setViewportSize(PHONE);
      await expect.poll(() => count(requests, 'sd')).toBeGreaterThan(0);
      await expect.poll(() => shown(page)).toBe('hq');
    });

    for (const size of [PHONE, PC]) {
      test(`all ${broken} at ${size.width}px ends in the colour panel, without a loop`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const requests = await servePictures(page, { maxres: broken, sd: broken, hq: broken });
        await page.goto('/en/talents');
        const panel = firstCard(page).getByTestId('talent-colour-panel');
        await expect(panel).toBeVisible();
        await settle(page);

        // `next/image` asks once more for a file that failed before hydration.
        const times = new Map<string, number>();
        for (const url of requests) times.set(url, (times.get(url) ?? 0) + 1);
        expect(Math.max(...times.values())).toBeLessThanOrEqual(2);

        const before = requests.filter((url) => times.has(url)).length;
        await page.setViewportSize(size === PHONE ? PC : PHONE);
        await settle(page);
        await expect(panel).toBeVisible();
        expect(requests.filter((url) => times.has(url)).length).toBe(before);
      });
    }
  }

  for (const size of [PHONE, PC]) {
    test(`every crop is in the right place at ${size.width}px`, async ({ page }) => {
      await page.setViewportSize(size);
      await servePictures(page, ALL_OK);
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).not.toBe('none');

      let different = 0;
      for (const { talentId, crop } of TALENT_PICTURES) {
        const art = page
          .getByTestId(`talent-card-${talentId}`)
          .locator('[data-testid^="video-art-"]');
        if ((await art.count()) === 0) continue;
        // The part that shows, in pixels of the 1280x720 picture.
        const place = await art.evaluate((box) => {
          const frame = box.querySelector('img')?.getBoundingClientRect() as DOMRect;
          const own = box.getBoundingClientRect();
          return {
            x: ((own.left - frame.left) / frame.width) * 1280,
            y: ((own.top - frame.top) / frame.height) * 720,
            width: (own.width / frame.width) * 1280,
            height: (own.height / frame.height) * 720,
          };
        });
        const square = size === PHONE;
        // Within 2 of the picture's 1280x720 pixels: boxes are rounded to 1/64px.
        const near = (actual: number, expected: number, what: string) =>
          expect(Math.abs(actual - expected), `${talentId} ${what}`).toBeLessThan(2);
        near(place.x, crop.x, 'x');
        near(place.y, square ? crop.squareY : crop.y, 'y');
        near(place.width, crop.width, 'width');
        near(place.height, square ? crop.width : (crop.width * 4) / 3, 'height');
        if (Math.abs(crop.squareY - crop.y) > 10) different += 1;
      }
      // Otherwise swapping `y` and `squareY` would go unnoticed.
      expect(different).toBeGreaterThan(0);
    });
  }
});

test.describe('Talents directory focus in forced colours', () => {
  for (const kind of ['picture', 'colour panel'] as const) {
    test(`both lines go all the way round a card with a ${kind}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.emulateMedia({ forcedColors: 'active' });
      const answer = kind === 'picture' ? 'ok' : 'blocked';
      await servePictures(page, { maxres: answer, sd: answer, hq: answer });
      await page.goto('/en/talents');
      const card = page.getByTestId(/^talent-card-/).nth(1);
      if (kind === 'picture') {
        await expect
          .poll(() => card.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
          .toBe(1280);
      } else {
        await expect(card.getByTestId('talent-colour-panel')).toBeVisible();
      }

      // From the keyboard, so `:focus-visible` applies.
      await page
        .getByTestId(/^talent-card-/)
        .first()
        .focus();
      await page.keyboard.press('Tab');
      await expect(card).toBeFocused();

      const box = await card.boundingBox();
      if (!box) throw new Error('no card');
      const shot = (await page.screenshot()).toString('base64');
      // Points along each side, 1px (the outline) and 3px (the border) from the edge.
      const colours = await page.evaluate(
        async ({ shot, box }) => {
          const bytes = Uint8Array.from(atob(shot), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
          context.drawImage(bitmap, 0, 0);
          const at = (x: number, y: number) =>
            context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data.join();
          return [1, 3].map((inset) => {
            const found = new Set<string>();
            for (let share = 0.1; share < 0.95; share += 0.1) {
              const x = box.x + box.width * share;
              const y = box.y + box.height * share;
              found.add(at(x, box.y + inset));
              found.add(at(x, box.y + box.height - inset));
              found.add(at(box.x + inset, y));
              found.add(at(box.x + box.width - inset, y));
            }
            return [...found];
          });
        },
        { shot, box },
      );
      const [outline, border] = colours;
      expect(outline).toHaveLength(1);
      expect(border).toHaveLength(1);
      expect(outline[0]).not.toBe(border[0]);
    });
  }
});
