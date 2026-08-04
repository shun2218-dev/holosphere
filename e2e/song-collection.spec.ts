import { expect, test } from '@playwright/test';

/**
 * Smoke journeys for the Song collection `/music/songs` (issue #256).
 *
 * Data-independence: the CI seed has no music streams, so the nightly-derived
 * `music_songs` table is empty there and the page renders its empty state —
 * itself the QA edge case "no songs derived yet". The populated grid is covered
 * by the `SongCard` unit + story tests.
 */
test.describe('Song collection', () => {
  test('renders (populated or encouraging) and leads back to the video catalog', async ({
    page,
  }) => {
    await page.goto('/en/music/songs');
    await expect(page.getByTestId('back-to-music')).toHaveAttribute('href', '/en/music');
    await expect(page.getByTestId('songs-count').or(page.getByTestId('songs-empty'))).toBeVisible();
  });

  test('the video catalog links to it — the two collections are siblings', async ({ page }) => {
    await page.goto('/en/music');
    await expect(page.getByTestId('music-songs-link')).toHaveAttribute('href', '/en/music/songs');
  });
});
