import { expect, type Page, test } from '@playwright/test';

/**
 * A search goes to its results as a link does (#618): the page being left stays, dimmed,
 * until they are ready, and the document is never loaded again. The addresses are the ones
 * a plain GET form makes, so without scripts nothing changes.
 *
 * The search in a talent's songs isn't here: CI's dataset has no songs, so the list and
 * its form don't show. It uses the same `SearchField` and `next/form`.
 */
const DELAY_MS = 700;

interface Search {
  name: string;
  from: string;
  text: string;
  /** The address it leads to, percent-encoded as a form does it. */
  to: string;
}

const encoded = encodeURIComponent('ぺこら');
const SEARCHES: Search[] = [
  { name: 'from the home page', from: '/ja', text: 'ぺこら', to: `/ja/music?q=${encoded}` },
  {
    name: 'on the music page, keeping its filter',
    from: '/ja/music?type=cover',
    text: 'ぺこら',
    to: `/ja/music?type=cover&q=${encoded}`,
  },
  {
    name: 'among the talents, keeping the branch',
    from: '/ja/talents?branch=jp',
    text: 'ぺこら',
    to: `/ja/talents?branch=jp&q=${encoded}`,
  },
  { name: 'with no text', from: '/ja/music', text: '', to: '/ja/music?q=' },
];

const box = (page: Page) => page.locator('main input[name="q"]').filter({ visible: true }).first();
const address = (page: Page) => page.url().replace(/^https?:\/\/[^/]+/, '');

/** Opens the page, holds back later page data, and marks the document as the same one. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => {
    const boxes = [...document.querySelectorAll('main input[name="q"]')];
    const shown = boxes.find((it) => it.checkVisibility());
    return !!shown && Object.keys(shown).some((key) => key.startsWith('__reactFiber'));
  });
  await page.route(
    (url) => url.searchParams.has('_rsc'),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
      await route.continue();
    },
  );
  await page.evaluate(() => {
    const seen = { dimmed: false, bad: 0 };
    const look = () => {
      if (document.documentElement.hasAttribute('data-nav-pending')) seen.dimmed = true;
      const mains = [...document.querySelectorAll('main')].filter((it) => it.checkVisibility());
      const placeholder = '[data-loading-placeholder], [aria-busy="true"]';
      if (mains.length !== 1 || !mains[0].innerText.trim()) seen.bad += 1;
      else if (mains[0].matches(placeholder) || mains[0].querySelector(placeholder)) seen.bad += 1;
    };
    new MutationObserver(look).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style', 'hidden', 'data-nav-pending'],
    });
    (window as unknown as { seen: typeof seen }).seen = seen;
  });
}

/** `undefined` once the document was loaded again. */
const seenIn = (page: Page) =>
  page.evaluate(() => (window as unknown as { seen?: { dimmed: boolean; bad: number } }).seen);

test.describe('Searching (#618)', () => {
  for (const { name, from, text, to } of SEARCHES) {
    test(`${name}: the old page, then the results`, async ({ page }) => {
      await open(page, from);
      await box(page).fill(text);
      await box(page).press('Enter');
      await expect.poll(() => address(page)).toBe(to);
      await expect(page.locator('html')).not.toHaveAttribute('data-nav-pending');
      await expect(box(page)).toHaveValue(text);
      expect(await seenIn(page)).toEqual({ dimmed: true, bad: 0 });
    });
  }

  test('the box keeps its focus, follows back and forward, and the count is read out', async ({
    page,
  }) => {
    await open(page, '/ja/talents');
    await box(page).fill('ぺこら');
    await box(page).press('Enter');
    await expect.poll(() => address(page)).toBe(`/ja/talents?q=${encoded}`);
    await expect(page.getByTestId('talent-card-sora')).toHaveCount(0);
    await expect(page.getByTestId('talent-card-pekora')).toBeVisible();
    await expect(box(page)).toBeFocused();
    await expect(page.getByTestId('search-result')).toHaveText('1人');

    await page.goBack();
    await expect(page.getByTestId('talent-card-sora')).toBeVisible();
    await expect(box(page)).toHaveValue('');
    await expect(page.getByTestId('search-clear')).toHaveCount(0);

    await page.goForward();
    await expect(page.getByTestId('talent-card-sora')).toHaveCount(0);
    await expect(box(page)).toHaveValue('ぺこら');

    // The × empties the box; the results stay until the next search.
    await page.getByTestId('search-clear').click();
    await expect(box(page)).toHaveValue('');
    await expect(box(page)).toBeFocused();
    expect(address(page)).toBe(`/ja/talents?q=${encoded}`);
    expect(await seenIn(page)).toEqual({ dimmed: true, bad: 0 });
  });

  test('the search button does the same as Enter', async ({ page }) => {
    await open(page, '/ja/talents');
    await box(page).fill('ぺこら');
    await page.getByTestId('talent-search-form').getByRole('button', { name: '検索' }).click();
    await expect.poll(() => address(page)).toBe(`/ja/talents?q=${encoded}`);
    expect(await seenIn(page)).toEqual({ dimmed: true, bad: 0 });
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

    test('the keyboard closes, so the results show', async ({ page }) => {
      await open(page, '/ja/talents');
      await box(page).tap();
      await box(page).fill('ぺこら');
      await box(page).press('Enter');
      await expect(box(page)).not.toBeFocused();
      await expect.poll(() => address(page)).toBe(`/ja/talents?q=${encoded}`);
      await expect(box(page)).toHaveValue('ぺこら');
    });
  });

  test.describe('without scripts', () => {
    test.use({ javaScriptEnabled: false });

    test('the form still leads to the same address', async ({ page }) => {
      await page.goto('/ja');
      await box(page).fill('ぺこら');
      await box(page).press('Enter');
      await expect.poll(() => address(page)).toBe(`/ja/music?q=${encoded}`);
    });
  });
});
