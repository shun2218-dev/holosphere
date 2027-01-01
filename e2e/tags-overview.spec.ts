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
      await expect(page.getByTestId('breadcrumb').getByRole('link').last()).toHaveAttribute(
        'href',
        '/en/tags',
      );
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

  test('keeps its point when a touch scrolls or zooms the page', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto('/en/tags');
    const week = page.getByTestId('trends-granularity-week');
    await week.tap();
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    const overlay = page.getByTestId('trends-overlay');
    const slider = page.getByTestId('trends-slider');
    const details = page.getByTestId('trends-tooltip');
    await overlay.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = await overlay.boundingBox();
    if (!box) throw new Error('The chart has no size');
    const newest = await slider.inputValue();

    // Playwright can only tap, so these are Chromium's own touches.
    const browserTouch = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...places: [number, number][]) =>
      browserTouch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: places.map(([x, y], id) => ({ x, y, id })),
      });
    const x = box.x + 20;
    const y = box.y + box.height / 2;

    const before = await page.evaluate(() => window.scrollY);
    await touch('touchStart', [x, y]);
    await expect(details).toBeVisible();
    for (let moved = 10; moved <= 120; moved += 10) await touch('touchMove', [x + 5, y + moved]);
    await touch('touchEnd');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(before);
    await expect(details).toHaveCount(0);
    await expect(slider).toHaveValue(newest);

    await overlay.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const scale = () => page.evaluate(() => window.visualViewport?.scale ?? 1);
    await touch('touchStart', [x + 80, y]);
    await touch('touchStart', [x + 80, y], [x + 120, y]);
    for (let moved = 5; moved <= 60; moved += 5) {
      await touch('touchMove', [x + 80 - moved, y], [x + 120 + moved, y]);
    }
    await touch('touchEnd');
    await expect.poll(scale).toBeGreaterThan(1.1);
    await expect(details).toHaveCount(0);
    await expect(slider).toHaveValue(newest);
    await context.close();
  });

  test('forgets a pen released outside the chart', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto('/en/tags');
    const week = page.getByTestId('trends-granularity-week');
    await week.click();
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    const overlay = page.getByTestId('trends-overlay');
    const slider = page.getByTestId('trends-slider');
    const details = page.getByTestId('trends-tooltip');
    await overlay.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = await overlay.boundingBox();
    if (!box) throw new Error('The chart has no size');
    const y = box.y + box.height / 2;
    const outside = box.y - 20;

    const input = await context.newCDPSession(page);
    const pen = (
      type: 'mouseMoved' | 'mousePressed' | 'mouseReleased',
      share: number,
      top: number,
      buttons: number,
    ) =>
      input.send('Input.dispatchMouseEvent', {
        type,
        x: box.x + box.width * share,
        y: top,
        button: type === 'mouseMoved' ? 'none' : 'left',
        buttons,
        clickCount: type === 'mouseMoved' ? 0 : 1,
        pointerType: 'pen',
      });
    await pen('mouseMoved', 0.1, y, 0);
    await expect(details).toBeVisible();
    const hovered = await slider.inputValue();
    await pen('mousePressed', 0.1, y, 1);
    await pen('mouseMoved', 0.6, y, 1);
    await expect(slider).not.toHaveValue(hovered);
    const dragged = await slider.inputValue();
    await pen('mouseMoved', 0.6, outside, 1);
    await pen('mouseReleased', 0.6, outside, 0);
    await expect(details).toHaveCount(0);

    // Only the release can have ended the press: there's no new press, and this move has
    // a button down. A press that was still held would follow it.
    await overlay.evaluate((element) => {
      element.addEventListener('pointermove', (event) => {
        const { pointerType, buttons } = event as PointerEvent;
        element.setAttribute('data-move', `${pointerType} ${buttons}`);
      });
    });
    await pen('mouseMoved', 0.1, y, 1);
    await expect(overlay).toHaveAttribute('data-move', 'pen 1');
    await expect(slider).toHaveValue(dragged);
    await expect(details).toHaveCount(0);
    await context.close();
  });

  test('forgets a press when Escape comes after it left the chart', async ({ page }) => {
    await page.goto('/en/tags');
    const week = page.getByTestId('trends-granularity-week');
    await week.click();
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    const overlay = page.getByTestId('trends-overlay');
    const slider = page.getByTestId('trends-slider');
    const details = page.getByTestId('trends-tooltip');
    await overlay.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = await overlay.boundingBox();
    if (!box) throw new Error('The chart has no size');
    const y = box.y + box.height / 2;

    await page.mouse.move(box.x + 2, y);
    await page.mouse.down();
    await expect(slider).toHaveValue('0');
    await page.mouse.move(box.x + 2, box.y - 20);
    await expect(details).toHaveCount(0);
    await page.keyboard.press('Escape');
    await overlay.evaluate((element) => {
      element.addEventListener('pointermove', (event) => {
        element.setAttribute('data-move', String((event as PointerEvent).buttons));
      });
    });
    await page.mouse.move(box.x + box.width - 2, y);
    await expect(overlay).toHaveAttribute('data-move', '1');
    await expect(slider).toHaveValue('0');
    await expect(details).toHaveCount(0);
    await page.mouse.up();
    await expect(details).toHaveCount(0);
    await expect(slider).not.toBeFocused();

    await page.mouse.move(box.x + box.width - 4, y);
    await expect(details).toBeVisible();
    await expect(slider).not.toHaveValue('0');
  });

  test('is closed after going back and forward', async ({ page }) => {
    await page.goto('/en/tags/collab');
    await page.getByTestId('breadcrumb').getByRole('link').last().click();
    await expect(page).toHaveURL(/\/en\/tags$/);
    const week = page.getByTestId('trends-granularity-week');
    await week.click();
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('trends-slider').focus();
    const details = page.getByTestId('trends-tooltip');
    await expect(details).toBeVisible();

    // Nothing takes focus away first, as a click on a link would.
    await page.evaluate(() => history.back());
    await expect(page.getByTestId('tag-summary')).toBeVisible();
    await page.evaluate(() => history.forward());
    await expect(week).toBeVisible();
    // The period is kept, so it's the same chart.
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    await expect(details).toHaveCount(0);
  });

  for (const button of ['left', 'middle', 'right'] as const) {
    test(`clears selected text when the ${button} button is pressed`, async ({ page }) => {
      await page.goto('/en/tags');
      const week = page.getByTestId('trends-granularity-week');
      await week.click();
      await expect(week).toHaveAttribute('aria-pressed', 'true');
      const selected = () => page.evaluate(() => getSelection()?.toString());
      await page.evaluate(() =>
        getSelection()?.selectAllChildren(document.querySelector('h1') as Element),
      );
      expect(await selected()).toBe('Tags');
      await page.getByTestId('trends-overlay').click({ button });
      expect(await selected()).toBe('');
    });
  }

  test('follows a sideways drag, and stays when it ends outside the chart', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto('/en/tags');
    const week = page.getByTestId('trends-granularity-week');
    await week.tap();
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    const overlay = page.getByTestId('trends-overlay');
    const slider = page.getByTestId('trends-slider');
    await overlay.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const box = await overlay.boundingBox();
    if (!box) throw new Error('The chart has no size');

    const browserTouch = await context.newCDPSession(page);
    const y = box.y + box.height / 2;
    const right = box.x + box.width - 2;
    const touch = (type: 'touchStart' | 'touchMove', x: number) =>
      browserTouch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y }] });
    await touch('touchStart', right);
    const outside = box.x - 20;
    await page.evaluate(() => {
      addEventListener('pointerup', (event) => {
        document.body.dataset.up = String(Math.round(event.clientX));
      });
    });
    for (let x = right; x > outside; x -= 20) await touch('touchMove', x);
    await touch('touchMove', outside);
    await browserTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('body')).toHaveAttribute('data-up', String(Math.round(outside)));
    await expect(slider).toHaveValue('0');
    await expect(slider).toBeFocused();
    await expect(page.getByTestId('trends-tooltip')).toBeVisible();
    await context.close();
  });

  test('closes with Escape while hovering', async ({ page }) => {
    await page.goto('/en/tags');
    const week = page.getByTestId('trends-granularity-week');
    await week.click();
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('trends-overlay').hover();
    const details = page.getByTestId('trends-tooltip');
    await expect(details).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
    await expect(week).toBeFocused();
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
