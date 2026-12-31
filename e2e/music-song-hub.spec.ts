import { expect, type Page, test } from '@playwright/test';

import { songKeyFromTag } from '../src/domain/song/song-key';
import { songHubHref } from '../src/domain/song/song-url';

/**
 * Smoke journeys for the song hub `/music/songs/[songKey]` (epic #153, issue
 * #156). Like `music.spec.ts`, e2e stays a thin smoke layer — the grouping /
 * lineage matrix lives in Vitest (`src/domain/song/song-hub.test.ts`,
 * `song-lineage.test.ts`, `music-url.test.ts`) and the Storybook play tests
 * (`SongVideos`, `SongHero`).
 *
 * Data-independence: CI seeds the demo dataset (`HOLOLIVE_DATASET`), which
 * contains NO cover/original streams — so on CI *every* song key resolves to
 * an empty group and legitimately not-founds. That makes the 404 contract the
 * only hub behavior provable in both worlds; every populated-hub journey
 * (order, kinds, the link to the rest) is covered by unit + story
 * tests and verified manually against restored production data (recorded on
 * the PR).
 *
 * Status code: the page checks the key before it streams, so an unknown key
 * is a real HTTP 404 (#284). The browser can't see the status, so it is
 * checked on the raw response here, and for every dynamic route in
 * `unknown-paths.spec.ts`.
 */
async function expectNotFound(page: Page, text = 'This page could not be found') {
  const response = await page.request.get(page.url(), { maxRedirects: 0 });
  expect(response.status()).toBe(404);
  await expect(page.getByText(text)).toBeVisible();
  // The not-found page carries its own robots meta alongside the layout's
  // default "index, follow" — what matters is that a noindex is present.
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
}

test.describe('Song hub — 404 contract (data-independent)', () => {
  // NOT covered here: a path containing an invalid percent sequence (e.g.
  // `/songs/%E0%A4%A` — even double-encoded) is rejected by the framework
  // ("failed to decode param" → 500) *before* any page code runs — the same
  // pre-existing behavior as `/talents/%E0%A4%A`. So is an encoded `%` on its own,
  // which is why `songHubHref` writes it as `~25` and the proxy moves old `%25`
  // links (#352). `tagFromSongKey`'s malformed-decode branch is pinned by its unit
  // tests instead.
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
    await expectNotFound(page, 'ページが見つかりませんでした');
  });

  test('sort/toggle params never resurrect an unknown key', async ({ page }) => {
    await page.goto('/en/music/songs/zz-no-such-song-hub-e2e?sort=views&shorts=include&karaoke=1');
    await expectNotFound(page);
  });

  // A `%`, `~` or `.` in the name (#352). What matters is that Next routes the link
  // to the page (a `%25` in the path was a 500 before the page ran): the page answers
  // 200 if the catalog has the song and 404 if not. The populated page is in
  // `page.test.tsx`.
  for (const name of ['100% Love', '50%2F50', '~25', 'ハッピー~', '.', '..']) {
    test(`routes the link to a song named ${name}`, async ({ request }) => {
      const path = songHubHref('ja', songKeyFromTag(name));
      expect(path).not.toContain('%25');
      const response = await request.get(path, { maxRedirects: 0 });
      expect([200, 404]).toContain(response.status());
    });
  }

  test('moves an old link with an encoded % to its new address', async ({ request }) => {
    const response = await request.get('/ja/music/songs/100%25-love?sort=views', {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toMatch(/\/ja\/music\/songs\/100~25-love\?sort=views$/);
  });
});

test('the picture, the backdrop and the button are one video, whatever the list shows (#616)', async ({
  page,
}) => {
  await page.goto('/en/music/songs');
  await expect(page.getByTestId('list-count').or(page.getByTestId('songs-empty'))).toBeVisible();
  const songs = page.locator('main a[href^="/en/music/songs/"]');
  // The CI seed has no songs, so there it is checked in `page.test.tsx` only.
  test.skip((await songs.count()) === 0, 'this database has no songs');

  const path = (await songs.first().getAttribute('href')) ?? '';
  const heroes: (string | undefined)[] = [];
  for (const search of ['', '?kind=cover', '?sort=views']) {
    await page.goto(`${path.split('?')[0]}${search}`);
    const href = await page.getByTestId('song-watch').getAttribute('href');
    const id = href?.split('v=')[1];
    await expect(page.getByTestId('song-hero-art').getByTestId(`video-art-${id}`)).toBeVisible();
    await expect(page.getByTestId('backdrop').locator('img')).toHaveAttribute(
      'src',
      new RegExp(`/${id}/`),
    );
    heroes.push(id);
  }
  expect(new Set(heroes).size).toBe(1);

  // A search for its name finds it first, with the same video.
  const name = (await page.getByTestId('song-hub-title').textContent()) ?? '';
  await page.goto(`/en/music?q=${encodeURIComponent(name)}`);
  await expect(
    page.getByTestId('song-match-link').getByTestId(`video-art-${heroes[0]}`),
  ).toBeVisible();
});
