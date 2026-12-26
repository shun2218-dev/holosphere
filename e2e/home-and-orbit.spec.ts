import { expect, test } from '@playwright/test';

test.describe('Home hub', () => {
  test('redirects a locale-less path to a prefixed locale', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/(en|ja)$/);
    await expect(page.getByRole('heading', { name: /HoloSphere/i, level: 1 })).toBeVisible();
  });

  test('one search leads to the results', async ({ page }) => {
    await page.goto('/ja');
    await page.getByTestId('music-search-input').fill('ビビデバ');
    await page.getByTestId('music-search-input').press('Enter');
    await expect(page).toHaveURL(/\/ja\/music\?q=/);
    await expect(page.getByTestId('music-search-input')).toHaveValue('ビビデバ');
  });

  test('links to every other view, and the brand returns here', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByTestId('home-activity')).toHaveAttribute(
      'href',
      '/en/talents?view=activity',
    );
    await expect(page.getByTestId('home-tags')).toHaveAttribute('href', '/en/tags');

    await page.getByTestId('home-collab').click();
    await expect(page).toHaveURL(/\/en\/talents\?view=collab$/);
    await page.getByTestId('nav-brand').click();
    await expect(page).toHaveURL(/\/en$/);
  });

  // The CI seed has no music, so 新しい歌 (#432) is hidden there; with songs it is
  // headed and leads to the catalog, newest first. Either way the page renders.
  test('新しい歌 is headed and leads to the catalog when there are songs', async ({ page }) => {
    await page.goto('/ja');
    await expect(page.getByRole('heading', { name: /HoloSphere/i, level: 1 })).toBeVisible();
    const section = page.getByTestId('new-songs');
    if ((await section.count()) > 0) {
      await expect(section.getByRole('heading', { level: 2, name: '新しい歌' })).toBeVisible();
      await expect(section.getByRole('link', { name: '新しい順にすべて見る' })).toHaveAttribute(
        'href',
        /^\/ja\/music/,
      );
    } else {
      await expect(page.getByTestId('new-songs-phone')).toHaveCount(0);
    }
  });
});

test.describe('Phone navigation', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the menu works with the keyboard, and Escape returns to its button', async ({ page }) => {
    await page.goto('/ja');
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await expect(nav.getByRole('link', { name: '楽曲' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'タグ' })).toBeHidden();

    const toggle = nav.getByRole('button', { name: 'メニュー' });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(nav.getByRole('link', { name: 'タグ' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('link', { name: 'ライブ' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('link', { name: 'タグ' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(nav.getByRole('link', { name: 'タグ' })).toBeHidden();
    await expect(toggle).toBeFocused();
  });
});

test.describe('Retired routes', () => {
  // The two routes the OOUI restructure removed. Links shared before it must
  // still land somewhere sensible — that is the whole point of the 308.
  test('/orbit and /analytics resolve to their presentations', async ({ page }) => {
    await page.goto('/en/orbit');
    await expect(page).toHaveURL(/\/en\/talents\?view=collab$/);
    await page.goto('/en/analytics');
    await expect(page).toHaveURL(/\/en\/talents\?view=activity$/);
  });
});

test.describe('Collab view (#418)', () => {
  test('with nobody chosen: the empty middle, the picker and the two sections', async ({
    page,
  }) => {
    // Visit the locale-prefixed path directly so the suite doesn't depend on
    // Accept-Language negotiation in the proxy.
    await page.goto('/en/talents?view=collab');
    await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
    await expect(page.getByTestId('collab-entry-centre')).toBeVisible();
    await expect(page.getByTestId('collab-picker')).toBeVisible();
    // No whole-roster graph any more (#491).
    await expect(page.getByTestId('collaboration-graph')).toHaveCount(0);
    await expect(page.getByTestId('collab-ego')).toHaveCount(0);
    await expect(page.getByTestId('branch-matrix')).toBeVisible();
    await expect(page.getByTestId('collab-share')).toBeVisible();
    // The stream-activity timeline moved out (#418).
    await expect(page.getByTestId('stream-timeline')).toHaveCount(0);
  });

  test('a suggestion round the empty middle becomes the middle, and 「選び直す」 comes back (#491)', async ({
    page,
  }) => {
    await page.goto('/ja/talents?view=collab');
    await expect(page.getByTestId('collab-entry-centre')).toHaveText(/誰を中心に\s*しますか/);
    await expect(page.getByTestId('collab-entry-caption')).toHaveText('この30日でコラボが多い人');
    // The 30 days up to the seed's newest stream: eight people, in roster order, not by
    // count (OOUI_MODEL §6.1). Pekora had the most, and isn't first.
    const suggestions = page.locator('[data-testid^="collab-entry-suggestion-"]');
    const order = ['fubuki', 'korone', 'pekora', 'flare', 'marine', 'kanata', 'towa', 'botan'];
    await expect(suggestions).toHaveCount(8);
    for (const [index, id] of order.entries()) {
      await expect(suggestions.nth(index)).toHaveAttribute(
        'data-testid',
        `collab-entry-suggestion-${id}`,
      );
    }
    await expect(page.getByTestId('collab-entry-suggestion-pekora')).toHaveAccessibleName(
      '兎田ぺこらを真ん中にする',
    );
    await page.getByTestId('collab-entry-suggestion-pekora').click();
    await expect(page).toHaveURL(/\/ja\/talents\?view=collab&talent=pekora$/);
    await expect(page.getByTestId('collab-ego-name')).toHaveText('兎田ぺこら');
    await expect(page.getByTestId('collab-entry')).toHaveCount(0);
    await page.getByTestId('collab-ego-reselect').click();
    await expect(page).toHaveURL(/\/ja\/talents\?view=collab$/);
    await expect(page.getByTestId('collab-entry-centre')).toBeVisible();
    await expect(page.getByTestId('collab-ego')).toHaveCount(0);
  });

  test('choosing a talent puts them in the middle, and a partner moves there', async ({ page }) => {
    await page.goto('/en/talents?view=collab');
    await page.getByTestId('collab-picker-pekora').click();
    await expect(page).toHaveURL(/\/en\/talents\?view=collab&talent=pekora$/);
    await expect(page.getByTestId('collab-ego-name')).toHaveText('Usada Pekora');
    await expect(page.getByTestId('collab-picker-pekora')).toHaveAttribute('aria-current', 'true');

    // The seed has Pekora on three streams each with Marine and Flare.
    await expect(page.getByTestId('collab-ego-partners').getByRole('link').first()).toHaveAttribute(
      'href',
      '/en/talents/marine',
    );
    // The count beside her name is the two's page (#430).
    await expect(page.getByTestId('collab-ego-row-pair-marine')).toHaveAttribute(
      'href',
      '/en/talents/pekora/with/marine',
    );
    await page.getByTestId('collab-ego-partner-marine').click();
    await expect(page).toHaveURL(/\/en\/talents\?view=collab&talent=marine&from=pekora$/);
    await expect(page.getByTestId('collab-ego-name')).toHaveText('Houshou Marine');
    // Above the map: the two's page, and the way back to Pekora.
    await expect(page.getByTestId('collab-ego-from-pair')).toHaveAttribute(
      'href',
      '/en/talents/pekora/with/marine',
    );
    await expect(page.getByTestId('collab-ego-from')).toContainText('3');
    await page.getByTestId('collab-ego-from-back').click();
    await expect(page).toHaveURL(/\/en\/talents\?view=collab&talent=pekora$/);
  });

  test('the map is in the server’s HTML, its partners plain links', async ({ request }) => {
    const html = await (await request.get('/ja/talents?view=collab&talent=pekora')).text();
    // The picker also links to everyone, so look only inside the map: from its
    // container to the partner list after it.
    const start = html.indexOf('data-testid="collab-ego-map"');
    const end = html.indexOf('data-testid="collab-ego-partners"', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const map = html.slice(start, end);
    const marine = map.match(/<a\b[^>]*data-testid="collab-ego-partner-marine"[^>]*>/)?.[0];
    expect(marine).toContain('href="/ja/talents?view=collab&amp;talent=marine&amp;from=pekora"');
    // And the heading is Pekora's, in the server's HTML too.
    expect(html).toMatch(/data-testid="collab-ego-name"[^>]*>兎田ぺこら</);
  });

  test('an unknown id shows the view as if nobody were chosen', async ({ page }) => {
    const response = await page.goto('/en/talents?view=collab&talent=no-such-talent');
    expect(response?.status()).toBe(200);
    await expect(page.getByTestId('collab-ego')).toHaveCount(0);
    await expect(page.getByTestId('collab-entry')).toBeVisible();
  });

  test('the search narrows the avatars', async ({ page }) => {
    await page.goto('/ja/talents?view=collab');
    await page.getByTestId('collab-picker-input').fill('ぺこ');
    await expect(page.getByTestId('collab-picker-list').getByRole('link')).toHaveCount(1);
  });
});
