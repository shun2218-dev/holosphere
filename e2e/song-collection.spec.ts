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
    await expect(page.getByTestId('music-view-videos')).toHaveAttribute('href', '/en/music');
    await expect(page.getByTestId('list-count').or(page.getByTestId('songs-empty'))).toBeVisible();
  });

  test('the video catalog links to it — the two collections are siblings', async ({ page }) => {
    await page.goto('/en/music');
    // Next keeps the page just left in the document, hidden.
    const songs = page.getByTestId('music-view-songs').filter({ visible: true });
    await expect(songs).toHaveAttribute('href', '/en/music/songs');
    await expect(page.getByTestId('music-view-videos')).toHaveAttribute('aria-current', 'true');
    await songs.click();
    await expect(page).toHaveURL(/\/en\/music\/songs$/);
    await expect(songs).toHaveAttribute('aria-current', 'true');
  });
});
