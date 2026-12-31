import { expect, type Page, test } from '@playwright/test';

/**
 * Smoke journeys for a talent's music sub-view `/talents/[talentId]/music`
 * (epic #153, issue #157; moved beneath the talent in #251; redesigned in #428).
 * The counts, tabs and lists live in Vitest (`talent-music.test.ts`) and the
 * stories (`TalentSongList`, `TalentMusicHeader`, `SongSteps`, `TalentMusicEmpty`).
 *
 * Data-independence: CI seeds the demo dataset (`HOLOLIVE_DATASET`) — real
 * talents (e.g. `sora`) but NO cover/original streams. So on CI every talent's
 * music page is the empty page, which is itself the QA edge case "talent with
 * zero music videos". Populated pages are covered by unit and story tests and
 * checked by hand on production data.
 */
async function expectNotFound(page: Page) {
  await expect(page.getByText('This page could not be found')).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
}

test.describe('Talent music sub-view', () => {
  test('an unknown talent id not-founds', async ({ page }) => {
    await page.goto('/en/talents/zz-no-such-talent/music');
    await expectNotFound(page);
  });

  test('with no music, says so and leads on, without any zeros', async ({ page }) => {
    await page.goto('/en/talents/sora/music');

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sora');
    // The parent of a sub-view is its object, not the section it used to live in.
    await expect(page.getByTestId('breadcrumb').getByRole('link').last()).toHaveAttribute(
      'href',
      '/en/talents/sora',
    );
    await expect(page.getByTestId('talent-music-empty')).toBeVisible();
    // To their recent videos, or to their page when it has none to jump to.
    await expect(page.getByTestId('talent-music-recent-link')).toHaveAttribute(
      'href',
      /^\/en\/talents\/sora(#recent)?$/,
    );
    await expect(page.getByTestId('talent-music-catalog-link')).toHaveAttribute(
      'href',
      '/en/music',
    );
    // No count, no tabs.
    await expect(page.getByTestId('talent-music-counts')).toHaveCount(0);
    await expect(page.getByTestId('talent-songs')).toHaveCount(0);
  });

  test('the old /music/talents/[id] address still resolves, keeping its view state', async ({
    page,
  }) => {
    // Links shared before the move must keep working — that is the whole point
    // of the 308, and the query has to survive or a shared filtered view resets.
    await page.goto('/en/music/talents/sora?type=cover');
    await expect(page).toHaveURL(/\/en\/talents\/sora\/music\?type=cover$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Sora');
  });

  // Through the real route: the proxy, the rewrites and the handler (#428). The CI
  // seed has no music videos, so it can't show a second batch following the first;
  // `music/rows/route.test.ts` checks that against 250 Shorts.
  test('the rows endpoint answers on the music page path, and refuses what it cannot serve', async ({
    request,
  }) => {
    const rows = await request.get('/en/talents/sora/music/rows?tab=shorts&from=96');
    expect(rows.status()).toBe(200);
    expect(rows.headers()['cache-control']).toContain('s-maxage=300');
    expect(rows.headers()['x-robots-tag']).toBe('noindex');
    expect(await rows.json()).toEqual({ groups: [], next: null, total: 0 });

    expect((await request.get('/en/talents/sora/music/rows?from=50')).status()).toBe(400);
    expect((await request.get('/en/talents/sora/music/rows')).status()).toBe(400);
    const unknown = await request.get('/en/talents/no-such-talent/music/rows?from=96');
    expect(unknown.status()).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'Not found' });
    // Without a locale, the proxy sends it on to the reader's locale, like a page.
    expect(
      (await request.get('/talents/sora/music/rows?from=96', { maxRedirects: 0 })).status(),
    ).toBe(307);
  });

  // The next batch fails, then works (#528). It needs more than the 96 songs a page
  // sends, so it is skipped on the CI seed, which has none; there the `MoreFailed`
  // and `MoreRetrySucceeds` stories check the same in a browser.
  test('a failed 「もっと見る」 says so, and the same button tries again', async ({ page }) => {
    let calls = 0;
    await page.route('**/music/rows?*', async (route) => {
      calls += 1;
      if (calls === 1) await route.fulfill({ status: 503, body: '' });
      else await route.continue();
    });
    await page.goto('/ja/talents/hoshimachi-suisei/music?tab=shorts');
    const list = page.getByTestId('talent-songs');
    await expect(list.or(page.getByTestId('talent-music-empty'))).toBeVisible();
    const more = page.getByTestId('talent-songs-more');
    const rows = page.locator('[data-song-row]');
    // A PC shows 24 rows, and the label has the number left: 「もっと見る（あと106本）」.
    const left = (await more.isVisible()) ? (await more.innerText()).replace(/\D/g, '') : '0';
    test.skip(24 + Number(left) <= 96, 'fewer than 97 songs in this database');
    for (const shown of [48, 72, 96]) {
      await more.click();
      await expect(rows).toHaveCount(shown);
    }
    // Nothing is left here to show, so this press fetches.
    await more.click();

    const band = page.getByTestId('error-band');
    await expect(band).toHaveText('続きを読み込めませんでした。');
    await expect(more).toHaveText('もう一度読み込む', { useInnerText: true });
    await expect(more).toBeFocused();
    await expect(rows).toHaveCount(96);

    await more.click();
    await expect(band).toHaveCount(0);
    await expect(page.locator('[data-song-row="96"] [data-song-title]')).toBeFocused();
  });

  // 「この7日で伸びた順」 (#432) reads the nightly `music_video_gains` rollup, which the
  // CI database has from the migrations but empty: the page must answer, not fail.
  test('the 7-day sort answers, with or without gains', async ({ page, request }) => {
    for (const path of ['/en/talents/sora/music?sort=gain', '/ja/talents/sora/music?sort=gain']) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
    }
    await page.goto('/en/talents/sora/music?sort=gain');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
