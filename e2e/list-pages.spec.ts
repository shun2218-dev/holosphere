import { expect, type Locator, type Page, test } from '@playwright/test';

/**
 * One skeleton for the list pages (#641): the title row, the search, the filters and the
 * list, in the same places on each. CI's data has no songs, so the music list is empty there;
 * its search and filters are not checked against a list.
 */
const PAGES = {
  music: { path: '/ja/music', search: 'music-search-form', switch: 'music-view-switch' },
  talents: { path: '/ja/talents', search: 'talent-search-form', switch: 'talent-view-switch' },
  lives: { path: '/ja/lives', search: 'live-performer-search', switch: 'live-view-switch' },
} as const;

/** Every list page and view. */
const ALL = [
  '/music',
  '/music/songs',
  '/talents',
  '/talents?group=asobimawaritai',
  '/talents?view=activity',
  '/talents?view=collab',
  '/talents?view=collab&talent=pekora',
  '/lives',
  '/lives?view=calendar',
  '/tags',
  '/tags/collab',
  '/branches/jp',
];

const boxOf = async (one: Locator) => {
  const box = await one.boundingBox();
  if (!box) throw new Error('not on the page');
  return { ...box, right: box.x + box.width };
};

const title = (page: Page) => page.locator('main h1');

/** Opens a page and waits until its data and its font are there. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('main [aria-busy="true"], main[aria-busy="true"]')).toHaveCount(0);
  await expect(title(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('at 1280px the title, the search and the filters start at one height on each page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const { path, search, switch: views } of Object.values(PAGES)) {
    await open(page, path);
    const header = await boxOf(page.locator('header').first());
    const below = header.y + header.height;
    const heading = await boxOf(title(page));
    expect(heading.y - below, path).toBe(36);
    expect(heading.height, path).toBe(68);
    const field = await boxOf(page.getByTestId(search));
    expect(field.y - below, path).toBe(126);
    // The switch is in the title's row, and ends where the search does.
    const frame = await boxOf(page.getByTestId(views));
    expect(frame.height, path).toBe(46);
    expect(frame.y + frame.height / 2, path).toBe(heading.y + heading.height / 2);
    expect(frame.right, path).toBe(field.right);
  }
  for (const [path, id] of [
    ['/ja/talents', 'talent-branch-all'],
    ['/ja/lives', 'live-kind-all'],
  ]) {
    await open(page, path);
    const header = await boxOf(page.locator('header').first());
    const filter = await boxOf(page.getByTestId(id));
    expect(filter.y - header.y - header.height, path).toBe(204);
  }
});

for (const width of [768, 1280, 1440, 1920]) {
  test(`at ${width}px the lists are as wide as the search field`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, '/ja/talents');
    const field = await boxOf(page.getByTestId('talent-search-form'));
    const wall = await boxOf(page.locator('main section ul').first());
    expect([wall.x, wall.right]).toEqual([field.x, field.right]);
    // A name starts at its アバター's edge.
    const card = page.getByTestId(/^talent-card-/).first();
    expect((await boxOf(card.locator('span[style*="color"]').first())).x).toBe(field.x);

    await open(page, '/ja/talents?group=asobimawaritai');
    const group = await boxOf(page.getByTestId('talent-group-members'));
    expect(group.x).toBe(field.x);

    await open(page, '/ja/tags/collab');
    const large = await boxOf(page.getByTestId('tag-videos-large'));
    expect([large.x, large.right]).toEqual([field.x, field.right]);

    await open(page, '/ja/lives');
    const lives = await boxOf(page.getByTestId('live-timeline'));
    const performer = await boxOf(page.getByTestId('live-performer-search'));
    expect([performer.x, performer.right]).toEqual([field.x, field.right]);
    expect([lives.x, lives.right]).toEqual([field.x, field.right]);
  });
}

test('on a phone the pictures reach the edges of the screen, and the filters fit one row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/ja/talents');
  const wall = await boxOf(page.locator('main section ul').first());
  expect([wall.x, wall.right]).toEqual([0, 390]);
  await open(page, '/ja/lives');
  const kinds = await page
    .getByTestId(/^live-kind-/)
    .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top));
  expect(kinds).toHaveLength(5);
  expect(new Set(kinds).size).toBe(1);
});

for (const lang of ['ja', 'en']) {
  for (const width of [320, 390, 1280]) {
    test(`/${lang}: one title at one height on every list page at ${width}px`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height: 844 });
      const tops = new Map<string, number>();
      for (const path of ALL) {
        await open(page, `/${lang}${path}`);
        await expect(title(page), path).toHaveCount(1);
        tops.set(path, (await boxOf(title(page))).y);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, path).toBeLessThanOrEqual(0);
      }
      expect(new Set(tops.values()).size, JSON.stringify([...tops])).toBe(1);
    });
  }
}

test('changing the view moves neither the title nor the search', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await open(page, '/ja/lives?kind=solo');
    const places = async () =>
      Promise.all(
        [title(page), page.getByTestId('live-view-switch'), page.getByRole('search')].map(boxOf),
      );
    const before = await places();
    await page.getByTestId('live-view-calendar').click();
    await expect(page).toHaveURL(/kind=solo&view=calendar$/);
    await expect(page.getByTestId('live-calendar')).toBeVisible();
    expect(await places()).toEqual(before);
  }
});

/**
 * CI's data has no songs, so the page says 0 there. This writes the real site's 2,380 over
 * it, in the page itself, to measure the row at its fullest in the site's own font. It also
 * measures it without a count, as it is until the count streams in: the switch must be in
 * the same place, or the page would jump when the count arrives.
 */
for (const [lang, onAPhone] of [
  ['ja', '2,380本'],
  ['en', '2,380'],
]) {
  test(`/${lang}/music: the title, a count of 2,380 and the switch fit one row at 320px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await open(page, `/${lang}/music`);
    const count = page.getByTestId('page-count');
    const views = page.getByTestId('music-view-switch');
    await expect(count).toBeVisible();

    await count.evaluate((element, text) => {
      // In English the shown number is apart from the one that is read out.
      (element.querySelector('[aria-hidden="true"]') ?? element).textContent = text;
    }, onAPhone);
    const heading = await boxOf(title(page));
    const full = await boxOf(views);
    expect(full.y + full.height / 2).toBe(heading.y + heading.height / 2);
    expect((await boxOf(count)).right).toBeLessThan(full.x);
    // Still the count written above: React hasn't put its own back.
    await expect(count).toContainText(onAPhone);

    await count.evaluate((element) => {
      element.style.display = 'none';
    });
    expect(await boxOf(views)).toEqual(full);
  });
}

test('nothing in the title row moves while the list streams in', async ({ page }) => {
  test.slow();
  for (const [lang, width] of [
    ['ja', 390],
    ['ja', 1280],
    ['en', 320],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    for (const { path: japanese } of Object.values(PAGES)) {
      const path = japanese.replace('/ja/', `/${lang}/`);
      await page.addInitScript(() => {
        const moved: string[] = [];
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as {
            sources: { node: Node | null }[];
          }[]) {
            for (const { node } of entry.sources) {
              const element = node instanceof Element ? node : node?.parentElement;
              const row = element?.closest('[data-testid="page-header"]');
              if (row) moved.push(element?.outerHTML.slice(0, 120) ?? '');
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
        (window as unknown as { moved: string[] }).moved = moved;
      });
      await open(page, path);
      expect(
        await page.evaluate(() => (window as unknown as { moved: string[] }).moved),
        `${path} at ${width}px`,
      ).toEqual([]);
    }
  }
});
