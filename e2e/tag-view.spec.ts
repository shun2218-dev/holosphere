import { expect, type Page, test } from '@playwright/test';

import { HOLOLIVE_DATASET } from '../src/data/hololive';
import { tagPath } from '../src/domain/tag/tag-url';

/**
 * Journeys for the tag view `/tags/[tag]` (issues #253 and #329).
 *
 * The populated page uses `collab`, the seed's most common tag. No seeded tag has more
 * than 20 talents, so opening the rest is covered by the `TagTalents` story instead.
 * Filtering and order (including that counts never change the talents' order) are in
 * `tag-view.test.ts`, and the other numbers of videos in the `TagVideos` stories.
 */
const TAG = 'collab';
const NEWEST = HOLOLIVE_DATASET.streams
  .filter(({ tags }) => tags.includes(TAG))
  .toSorted((a, b) => b.startedAt.localeCompare(a.startedAt));
/** The page shows this many videos, but its heading counts them all. */
const SHOWN = 27;
const HOSTS = new Set(NEWEST.map(({ hostId }) => hostId)).size;

/** No sideways scrolling, and every link and button is at least 44px high. */
async function checkLayout(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  const targets = page.locator(
    '[data-testid="breadcrumb"] a, [data-testid="tag-talents"] a, [data-testid="tag-talents"] summary, [data-testid^="tag-video-"] a[href^="/"]',
  );
  for (const box of await targets.evaluateAll((elements) =>
    elements.map((el) => {
      // A `focus-box` link is as wide as its text: what you tap is its `::before`.
      const box = el.getBoundingClientRect();
      const before = Number.parseFloat(getComputedStyle(el, '::before').width) || 0;
      return { width: Math.max(box.width, before), height: box.height };
    }),
  )) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
}

test.describe('Tag view', () => {
  test('a tag nobody has used renders an empty state, not a 404', async ({ page }) => {
    await page.goto('/en/tags/zz-no-such-tag');
    await expect(page.getByTestId('tag-empty')).toBeVisible();
    await expect(page.getByTestId('tag-summary')).toHaveCount(0);
    await expect(page.getByTestId('tag-recent')).toHaveCount(0);
    await expect(page.getByTestId('tag-talents')).toHaveCount(0);
    await expect(page.getByText('This page could not be found')).toHaveCount(0);
    await checkLayout(page);
  });

  test('leads back to the tag list', async ({ page }) => {
    await page.goto('/ja/tags/zz-no-such-tag');
    await page.getByTestId('breadcrumb').getByRole('link').last().click();
    await expect(page).toHaveURL(/\/ja\/tags$/);
    await expect(page.getByTestId('tags-category-trends')).toBeVisible();
  });

  for (const tag of [
    'Ace Attorney 2',
    'AC/DC',
    '100%',
    '50%2F50',
    'C#',
    'What?',
    '歌枠',
    '~25',
    '.',
    '..',
    '~2E',
  ]) {
    test(`opens the link to a tag named ${tag}`, async ({ page }) => {
      const response = await page.goto(tagPath('en', tag));
      expect(response?.status()).toBe(200);
      await expect(page.getByTestId('tag-empty')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(`#${tag}`);
      expect((await page.title()).startsWith(`#${tag} `)).toBe(true);
    });
  }

  test('shows the newest videos first, and links to their talents', async ({ page }) => {
    await page.goto(`/en/tags/${TAG}`);
    await expect(page.getByTestId('tag-summary')).toHaveText(
      `${NEWEST.length} streams, ${HOSTS} hosts`,
    );

    const videos = page.getByTestId(/^tag-video-link-/);
    const shown = NEWEST.slice(0, SHOWN);
    await expect(videos).toHaveCount(shown.length);
    expect(
      await videos.evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
    ).toEqual(shown.map(({ id }) => `https://www.youtube.com/watch?v=${id}`));
    await expect(page.getByTestId('tag-videos-large').locator('> li')).toHaveCount(3);

    const talent = page.getByTestId('tag-talents').getByRole('link').first();
    const href = await talent.getAttribute('href');
    expect(href).toMatch(/^\/en\/talents\/[\w-]+$/);
    await talent.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
  });

  for (const locale of ['ja', 'en']) {
    for (const width of [320, 390, 768, 1024, 1280]) {
      test(`fits at ${width}px in ${locale}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}/tags/${TAG}`);
        await expect(page.getByTestId('tag-summary')).toBeVisible();
        await checkLayout(page);

        // Columns: text beside a small picture on phones, then three, then four.
        const cards = await page
          .getByTestId('tag-videos-rest')
          .locator('> li')
          .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().toJSON()));
        const inFirstRow = cards.filter(({ top }) => Math.abs(top - cards[0].top) < 1).length;
        expect(inFirstRow).toBe(width < 768 ? 1 : width < 1024 ? 3 : 4);
        // No card spans columns, even when its row has empty cells.
        for (const card of cards) expect(card.width).toBeCloseTo(cards[0].width, 0);
      });
    }
  }

  test('another spelling of a known tag is a real 308 to the canonical spelling (#383)', async ({
    page,
    request,
  }) => {
    // The raw response, not the browser's final page: a prerendered 200 would hide it.
    const raw = await request.get('/en/tags/minecraft?x=1', { maxRedirects: 0 });
    expect(raw.status()).toBe(308);
    expect(raw.headers().location).toMatch(/\/en\/tags\/Minecraft\?x=1$/);
    // The canonical page answers itself (no loop) and lists the lower-case seed rows.
    const canonical = await request.get('/en/tags/Minecraft', { maxRedirects: 0 });
    expect(canonical.status()).toBe(200);
    await page.goto('/en/tags/minecraft');
    await expect(page).toHaveURL(/\/en\/tags\/Minecraft$/);
    await expect(page.getByTestId('tag-summary')).toHaveText(/^\d+ streams?, \d+ hosts?$/);
    await expect(page.getByTestId('tag-empty')).toHaveCount(0);
  });

  test('has nothing to focus in its placeholder', async ({ request }) => {
    // The HTML starts with the placeholder. A link in it would lose focus when the page
    // replaces it.
    const html = await (await request.get(`/en/tags/${TAG}`)).text();
    const placeholder = /<main[^>]*aria-busy="true"[\s\S]*?<\/main>/.exec(html)?.[0];
    expect(placeholder).toBeTruthy();
    expect(placeholder).not.toMatch(/<(a|button|input|summary)\b/);
  });

  // NOT covered here: a path containing an invalid percent sequence (e.g.
  // `/tags/%E0%A4%A`) is rejected by the framework ("failed to decode param" →
  // 500) *before* any page code runs — the same pre-existing behavior the song
  // hub spec documents. So is an encoded `%` on its own (`/tags/100%25`), which is
  // why `tagPath` never makes one. `tagFromParam`'s malformed-decode branch is
  // pinned by its unit tests instead.
});
