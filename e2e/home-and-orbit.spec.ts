import { expect, type Page, test } from '@playwright/test';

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
    // Next keeps the home page in the document, hidden, with its own box.
    await expect(page.getByRole('searchbox', { name: '楽曲を検索', exact: true })).toHaveValue(
      'ビビデバ',
    );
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

  // The CI seed has no music, so 新しい歌 (#432) says so there (#529); with songs it leads
  // to the catalog, newest first.
  test('新しい歌 leads to the catalog, or says that there are no songs yet', async ({ page }) => {
    await page.goto('/ja');
    await expect(page.getByRole('heading', { name: /HoloSphere/i, level: 1 })).toBeVisible();
    const section = page.getByTestId('new-songs');
    await expect(section.getByRole('heading', { level: 2, name: '新しい歌' })).toBeVisible();
    const empty = page.getByTestId('new-songs-empty');
    if ((await empty.count()) === 0) {
      await expect(section.getByRole('link', { name: '新しい順にすべて見る' })).toHaveAttribute(
        'href',
        /^\/ja\/music/,
      );
    } else {
      await expect(empty).toHaveText('新しい歌はまだありません。');
    }
  });
});

for (const [name, viewport] of [
  ['a PC', { width: 1280, height: 800 }],
  ['a phone', { width: 390, height: 844 }],
] as const) {
  test.describe(`The menu on ${name} (#636)`, () => {
    test.use({ viewport });

    test('works with the keyboard, and Escape returns to its button', async ({ page }) => {
      await page.goto('/ja');
      const nav = page.getByRole('navigation', { name: 'メインメニュー' });
      await expect(nav.getByTestId('nav-music')).toBeVisible();
      await expect(nav.getByTestId('nav-lives')).toBeVisible({ visible: name === 'a PC' });

      const button = nav.locator('button[aria-haspopup="dialog"]');
      const menu = page.getByRole('dialog', { name: 'メニュー' });
      await expect(menu).toBeHidden();
      // Once, and maybe before React listens: the browser opens it by itself then.
      await button.press('Enter');
      await expect(menu).toBeVisible();
      await expect(menu.getByRole('button', { name: 'メニューを閉じる' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(menu.getByTestId('menu-brand')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(menu.getByRole('link', { name: 'Music 楽曲', exact: true })).toBeFocused();

      // Once round: the focus never lands on the page behind.
      const links = await menu.getByRole('link').count();
      for (let press = 0; press < links + 2; press += 1) {
        await page.keyboard.press('Tab');
        const outside = await page.evaluate(() => {
          const at = document.activeElement;
          return at !== document.body && !at?.closest('dialog');
        });
        expect(outside).toBe(false);
      }

      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(button).toBeFocused();
    });

    test('nothing moves, and the page behind neither scrolls nor can be pressed', async ({
      page,
    }) => {
      await page.goto('/ja/talents');
      await expect(page.getByTestId('talent-card-pekora')).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 30));
      const place = () =>
        page.evaluate(() => {
          const box = document
            .querySelector('[data-testid="talent-card-pekora"]')
            ?.getBoundingClientRect();
          return [window.scrollY, box?.x, box?.y, box?.width];
        });
      const before = await place();
      const menu = page.getByRole('dialog', { name: 'メニュー' });
      // Not `click()`, which would first scroll the whole button back into view.
      await page
        .locator('button[aria-haspopup="dialog"]')
        .evaluate((it: HTMLElement) => it.click());
      await expect(menu).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-menu-open', '');
      await page.mouse.move(20, 400);
      await page.mouse.wheel(0, 600);
      // Longer than the menu takes to open.
      await page.waitForTimeout(500);
      expect(await place()).toEqual(before);
      // Its own logo and × show, though the header has begun to scroll away.
      await expect(menu.getByTestId('menu-brand')).toBeInViewport({ ratio: 1 });
      await expect(menu.getByRole('button')).toBeInViewport({ ratio: 1 });

      await page.mouse.click(20, 400);
      await expect(menu).toBeHidden();
      await expect(page).toHaveURL(/\/ja\/talents$/);
      expect(await place()).toEqual(before);
    });

    test('a link closes it: another view, then the page already shown', async ({ page }) => {
      await page.goto('/ja/talents');
      const button = page.locator('button[aria-haspopup="dialog"]');
      const menu = page.getByRole('dialog', { name: 'メニュー' });
      const collab = menu.getByRole('link', { name: 'コラボ' });
      await button.click();
      await expect(menu).toBeVisible();
      await expect(menu.locator('[aria-current="page"]')).toHaveText('Talents タレント');
      await collab.click();
      await expect(menu).toBeHidden();
      await expect(page).toHaveURL(/\/ja\/talents\?view=collab$/);

      await button.click();
      await expect(menu.locator('[aria-current="page"]')).toHaveText('コラボ');
      await collab.click();
      await expect(menu).toBeHidden();

      // The other language keeps the view.
      await button.click();
      await menu.getByRole('link', { name: 'English' }).click();
      await expect(page).toHaveURL(/\/en\/talents\?view=collab$/);
    });
  });
}

/** Holds back what matches until the returned function is called. */
async function holdBack(page: Page, matches: (url: URL) => boolean) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(matches, async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

test.describe('The menu while something is slow (#636)', () => {
  // The 404 page: it has the header, and nothing to wait for.
  const QUIET = '/ja/missing';

  test('opens and closes before the scripts run, and stays open when they do', async ({ page }) => {
    const release = await holdBack(
      page,
      (url) => url.pathname.startsWith('/_next/static/') && url.pathname.endsWith('.js'),
    );
    await page.goto(QUIET, { waitUntil: 'commit' });
    // The HTML is all there: the footer comes after the menu.
    await expect(page.getByTestId('site-disclaimer')).toBeVisible();
    const button = page.locator('button[aria-haspopup="dialog"]');
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    const close = menu.getByRole('button', { name: 'メニューを閉じる' });
    await button.press('Enter');
    await expect(menu).toBeVisible();
    await expect(close).toBeFocused();
    await close.click();
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();

    await button.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu.getByTestId('menu-brand')).toBeFocused();
    release();
    // React takes the open menu over: the page stops, and the focus stays where it was.
    await expect(page.locator('html')).toHaveAttribute('data-menu-open', '');
    await expect(menu).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByTestId('menu-brand')).toBeFocused();
    // One press, one change: the browser's own way doesn't open it again.
    await close.click();
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    await expect(page.locator('html')).not.toHaveAttribute('data-menu-open');
    await button.click();
    await expect(menu).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-menu-open', '');
  });

  test('opened again while a page loads, it closes when that page comes', async ({ page }) => {
    await page.goto(QUIET);
    const button = page.locator('button[aria-haspopup="dialog"]');
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    await button.click();
    await expect(page.locator('html')).toHaveAttribute('data-menu-open', '');
    const release = await holdBack(page, (url) => url.searchParams.has('_rsc'));
    await menu.getByRole('link', { name: 'Talents タレント', exact: true }).click();
    await expect(menu).toBeHidden();
    await button.click();
    await expect(menu).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${QUIET}$`));

    release();
    await expect(page).toHaveURL(/\/ja\/talents$/);
    await expect(menu).toBeHidden();
    await expect(page.locator('html')).not.toHaveAttribute('data-menu-open');
  });
});

test.describe('The menu with less motion (#636)', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('opens and closes at once', async ({ page }) => {
    await page.goto('/ja');
    const button = page.locator('button[aria-haspopup="dialog"]');
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    await button.click();
    await expect(menu).toBeVisible();
    const moving = () =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((it) => (it.effect as KeyframeEffect).target?.closest('header')).length,
      );
    await menu.getByRole('button').evaluate((it: HTMLElement) => it.click());
    expect(await moving()).toBe(0);
    await expect(menu).toBeHidden();
    await button.evaluate((it: HTMLElement) => it.click());
    expect(await moving()).toBe(0);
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
    await expect(page.getByTestId('collab-ego')).toHaveCount(0);
    await expect(page.getByTestId('branch-matrix')).toBeVisible();
    await expect(page.getByTestId('collab-share')).toBeVisible();
  });

  test('a suggestion round the empty middle becomes the middle, and 「選び直す」 comes back (#491)', async ({
    page,
  }) => {
    await page.goto('/ja/talents?view=collab');
    await expect(page.getByTestId('collab-entry-centre')).toHaveText(/誰を中心に\s*しますか/);
    await expect(page.getByTestId('collab-entry-caption')).toHaveText(
      'この30日でコラボが多いタレント',
    );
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
