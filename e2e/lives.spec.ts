import { expect, test } from '@playwright/test';

/** Journeys for the lives (#503, #504, #511). The lives come from a file, not the database. */
test.describe('Lives', () => {
  test('is reached from the nav, and narrows to a performer and a kind', async ({ page }) => {
    await page.goto('/ja/tags');
    await page.getByTestId('nav-lives').click();
    await expect(page).toHaveURL(/\/ja\/lives$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lives ライブ');
    await expect(page.getByTestId('nav-lives')).toHaveAttribute('aria-current', 'page');

    await page.getByTestId('live-performer-input').fill('わため');
    await page.getByTestId('live-performer-watame').click();
    await expect(page).toHaveURL(/\/ja\/lives\?talent=watame$/);
    await expect(page.getByTestId('live-performer-selected')).toContainText('角巻わため');

    await page.getByTestId('live-kind-solo').click();
    await expect(page).toHaveURL(/kind=solo&talent=watame$/);
    await expect(page.getByTestId('live-timeline').getByRole('article')).toHaveCount(3);

    await page.getByTestId('live-performer-clear').click();
    await expect(page).toHaveURL(/\/ja\/lives\?kind=solo$/);
    await expect(page.getByTestId('live-performer-input')).toHaveValue('');
    // Pressing the × moves focus to the field that came back (#525)…
    await expect(page.getByTestId('live-performer-input')).toBeFocused();
    await page.goBack();
    await expect(page.getByTestId('live-performer-selected')).toBeVisible();
    // …but Back and Forward don't.
    await page.goForward();
    await expect(page.getByTestId('live-performer-input')).toBeVisible();
    await expect(page.getByTestId('live-performer-input')).not.toBeFocused();
  });

  test('switches to the calendar, where the years and filters stay in the address', async ({
    page,
  }) => {
    await page.goto('/ja/lives');
    await page.getByTestId('live-view-calendar').click();
    await expect(page).toHaveURL(/\/ja\/lives\?view=calendar$/);
    await expect(page.getByTestId('live-calendar')).toBeVisible();

    await page.goto('/ja/lives?view=calendar&year=2025');
    await page.getByTestId('live-calendar-previous').click();
    await expect(page).toHaveURL(/view=calendar&year=2024$/);
    await expect(page.getByRole('heading', { level: 2 })).toContainText('2024');
    await page.getByTestId('live-kind-fes').click();
    await expect(page).toHaveURL(/kind=fes&view=calendar&year=2024$/);

    await page.getByTestId('live-view-list').click();
    await expect(page).toHaveURL(/\/ja\/lives\?kind=fes$/);
    await page.goBack();
    await page.getByTestId('live-5th-fes').getByRole('link').click();
    await expect(page).toHaveURL(/\/ja\/lives\/5th-fes$/);
  });

  test('reads a search sent before the page can handle it', async ({ page }) => {
    // Without the site's scripts, Enter sends the form itself.
    await page.route('**/_next/static/**/*.js*', (route) => route.abort());
    await page.goto('/en/lives?kind=fes');
    await page.getByTestId('live-performer-input').fill('watame');
    await page.getByTestId('live-performer-input').press('Enter');
    await expect(page).toHaveURL(/\/en\/lives\?kind=fes&q=watame$/);
    await expect(page.getByTestId('live-performer-input')).toHaveValue('watame');
    await expect(page.getByTestId('live-performer-watame')).toBeVisible();

    await page.unroute('**/_next/static/**/*.js*');
    await page.reload();
    await page.getByTestId('live-performer-watame').click();
    await expect(page).toHaveURL(/kind=fes&talent=watame$/);
  });

  test('takes an edited search out of the address', async ({ page }) => {
    await page.goto('/en/lives?kind=solo&q=watame#lives-2024');
    await expect(page.getByTestId('live-performer-watame')).toBeVisible();
    await expect(async () => {
      await page.getByTestId('live-performer-input').fill('miko');
      await expect(page).toHaveURL(/\/en\/lives\?kind=solo#lives-2024$/, { timeout: 1000 });
    }).toPass();
    await expect(page.getByTestId('live-performer-miko')).toBeVisible();
    await expect(page.getByTestId('live-performer-watame')).toBeHidden();
  });

  test('opens a live from the faces in its row', async ({ page }) => {
    await page.goto('/ja/lives?talent=watame&kind=solo');
    const row = page.getByTestId('live-new-underworld-order');
    const face = row.getByTestId('talent-avatar').first();
    // `force` skips the wait for the streamed list to be shown, so wait here.
    await expect(face).toBeVisible();
    // `force`: the link lies over the face, and the click has to land on whatever is there.
    await face.click({ force: true });
    await expect(page).toHaveURL(/\/ja\/lives\/new-underworld-order$/);
  });

  test('opens a live, where choosing someone leaves only their songs', async ({ page }) => {
    await page.goto('/ja/lives?kind=fes');
    await page.getByRole('link', { name: 'hololive 6th fes. Color Rise Harmony' }).click();
    await expect(page).toHaveURL(/\/ja\/lives\/6th-fes$/);
    const setlist = page.getByTestId('live-setlist');
    await expect(setlist.getByRole('listitem')).toHaveCount(106);

    await page.getByTestId('live-cast-hoshimachi-suisei').click();
    await expect(page).toHaveURL(/talent=hoshimachi-suisei$/);
    await expect(page.getByTestId('live-setlist-chosen')).toContainText('星街すいせい');
    await expect(setlist.getByText('ラヴレター')).toHaveCount(0);

    await setlist.getByRole('link', { name: 'STAGE1' }).click();
    await expect(page).toHaveURL(/talent=hoshimachi-suisei&show=stage1$/);
    await expect(setlist.getByRole('listitem')).toHaveCount(4);

    await page.getByTestId('live-setlist-clear').click();
    await expect(page).toHaveURL(/\/ja\/lives\/6th-fes\?show=stage1$/);
    await expect(page.getByTestId('live-setlist-chosen')).toHaveCount(0);
    const heading = setlist.getByRole('heading', { level: 2 });
    await expect(heading).toBeFocused();

    // Only the × moves focus (#525): Back and Forward leave it where it is.
    await heading.evaluate((element) => element.blur());
    await page.goBack();
    await expect(page.getByTestId('live-setlist-chosen')).toBeVisible();
    await expect(heading).not.toBeFocused();
    await page.goForward();
    await expect(page.getByTestId('live-setlist-chosen')).toHaveCount(0);
    await expect(heading).not.toBeFocused();

    await page.getByTestId('breadcrumb').getByRole('link').last().click();
    await expect(page).toHaveURL(/\/ja\/lives$/);
  });

  test('the × in a setlist finds its own heading, not the one on a page kept hidden', async ({
    page,
  }) => {
    await page.goto('/ja/lives/6th-fes');
    await page.getByTestId('breadcrumb').getByRole('link').last().click();
    await expect(page).toHaveURL(/\/ja\/lives$/);
    await page.getByRole('link', { name: 'hololive English 4th Concert -Serendipity-' }).click();
    await expect(page).toHaveURL(/\/ja\/lives\/serendipity$/);
    // Next keeps the first live hidden, with the same ids.
    await expect(page.locator('#live-setlist')).toHaveCount(2);

    await page.getByTestId('live-cast-mori-calliope').filter({ visible: true }).click();
    await expect(page).toHaveURL(/talent=mori-calliope$/);
    await page.getByTestId('live-setlist-clear').filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/ja\/lives\/serendipity$/);
    await expect(page.locator('#live-setlist').filter({ visible: true })).toBeFocused();
  });

  test('is reached from a talent’s page, narrowed to them (#505)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    // A talent with videos in the seed: without any, the page is the short empty one.
    await page.goto('/ja/talents/pekora');
    const lives = page.locator('section#lives');
    const all = lives.getByTestId('talent-lives-all');
    await expect(all).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    await all.click();
    await expect(page).toHaveURL(/\/ja\/lives\?talent=pekora$/);
    await page.goBack();
    // Any live whose page can show one performer, as the newest ones change.
    await lives.locator('article a[href$="?talent=pekora"]').first().click();
    await expect(page).toHaveURL(/\/ja\/lives\/[a-z0-9-]+\?talent=pekora$/);
  });

  test('answers an unknown live with a 404', async ({ page }) => {
    expect((await page.goto('/ja/lives/no-such-live'))?.status()).toBe(404);
    expect((await page.goto('/en/lives/6th-fes'))?.status()).toBe(200);
  });

  test('keeps the performers apart on the narrowest phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto('/ja/lives/6th-fes');
    const faces = page.getByTestId('live-cast').getByTestId('talent-avatar');
    // A box can only be measured once the streamed page is shown.
    await expect(faces.nth(1)).toBeVisible();
    const [first, second] = [await faces.nth(0).boundingBox(), await faces.nth(1).boundingBox()];
    if (!first || !second) throw new Error('no performers');
    expect(first.y).toBe(second.y);
    expect(first.x + first.width).toBeLessThanOrEqual(second.x);
  });

  for (const slug of [
    '6th-fes',
    'rebellion',
    'serendipity',
    'dream-spark',
    '2nd-fes',
    'promesse-de-neige',
    'world-tour-25',
    'once-upon-a-stellar',
    'spectra-of-nova',
  ]) {
    for (const width of [320, 1280]) {
      test(`${slug} fits at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/en/lives/${slug}`);
        await expect(page.getByTestId('live-setlist')).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
      });
    }
  }

  for (const locale of ['ja', 'en']) {
    for (const width of [320, 390, 768, 1280]) {
      test(`fits at ${width}px in ${locale}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}/lives`);
        await expect(page.getByTestId('live-timeline')).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
      });

      test(`the calendar fits at ${width}px in ${locale}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}/lives?view=calendar&year=2025`);
        await expect(page.getByTestId('live-calendar')).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
      });
    }
  }
});
