import { expect, type Page, test } from '@playwright/test';

/**
 * Smoke journeys for the song hub `/music/songs/[songKey]` (epic #153, issue
 * #156). Like `music.spec.ts`, e2e stays a thin smoke layer — the grouping /
 * lineage matrix lives in Vitest (`src/domain/song-hub.test.ts`,
 * `song-lineage.test.ts`, `music-url.test.ts`) and the Storybook play tests
 * (`SongLineage`, `SongHubControls`).
 *
 * Data-independence: CI seeds the demo dataset (`HOLOLIVE_DATASET`), which
 * contains NO cover/original streams — so on CI *every* song key resolves to
 * an empty group and legitimately not-founds. That makes the 404 contract the
 * only hub behavior provable in both worlds; every populated-hub journey
 * (lineage order, pioneer badge, sort/toggle links) is covered by unit + story
 * tests and verified manually against restored production data (recorded on
 * the PR).
 *
 * Status-code note (same trait as the talent page, recorded on epic #153):
 * under Cache Components the route's static shell is prerendered, so the
 * response streams with HTTP 200 and `notFound()` resolves *inside* the
 * Suspense boundary — the 404 contract is therefore the rendered not-found
 * UI plus a `noindex` robots meta, not the status line.
 */
async function expectNotFound(page: Page, text = 'This page could not be found') {
  await expect(page.getByText(text)).toBeVisible();
  // The streamed not-found injects its own robots meta alongside the layout's
  // default "index, follow" — what matters is that a noindex is present.
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
}

test.describe('Song hub — 404 contract (data-independent)', () => {
  // NOT covered here: a path containing an invalid percent sequence (e.g.
  // `/songs/%E0%A4%A` — even double-encoded) is rejected by the framework
  // ("failed to decode param" → 500) *before* any page code runs — the same
  // pre-existing behavior as `/talents/%E0%A4%A`. `tagFromSongKey`'s
  // malformed-decode branch is pinned by its unit tests instead.
  test('a key that canonicalizes to nothing (hyphens only) not-founds', async ({ page }) => {
    // `songKeyFromTag('---')` → '' → tagFromSongKey → null → notFound().
    await page.goto('/en/music/songs/---');
    await expectNotFound(page);
  });

  test('a key nothing in the catalog carries not-founds', async ({ page }) => {
    await page.goto('/en/music/songs/zz-no-such-song-hub-e2e');
    await expectNotFound(page);
  });

  test('a stoplisted category tag never mints a hub', async ({ page }) => {
    // `singing_stream` is a category tag: stoplisted from song grouping, so a
    // hub URL for it must not-found even though many videos carry the tag.
    await page.goto('/en/music/songs/singing_stream');
    await expectNotFound(page);
  });

  test('a whitespace-only key (canonicalizes to nothing) not-founds', async ({ page }) => {
    await page.goto('/en/music/songs/%20%20');
    await expectNotFound(page);
  });

  test('the ja locale not-founds the same way', async ({ page }) => {
    await page.goto('/ja/music/songs/zz-no-such-song-hub-e2e');
    await expectNotFound(page, 'ページが見つかりません');
  });

  test('sort/toggle params never resurrect an unknown key', async ({ page }) => {
    await page.goto('/en/music/songs/zz-no-such-song-hub-e2e?sort=views&shorts=include&karaoke=1');
    await expectNotFound(page);
  });
});
