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
        // A page inside a list has its trail above the title, 8px higher (#701).
        const lower = (await page.getByTestId('breadcrumb').count()) * 8;
        tops.set(path, (await boxOf(title(page))).y - lower);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, path).toBeLessThanOrEqual(0);
        // One h1 in the whole page, and no heading more than one level below the last.
        const levels = await page.evaluate(() =>
          [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')]
            .filter((it) => it.checkVisibility())
            .map((it) => Number(it.tagName[1])),
        );
        expect(
          levels.filter((level) => level === 1),
          path,
        ).toHaveLength(1);
        const skipped = levels.filter((level, index) => level > (levels[index - 1] ?? 0) + 1);
        expect(skipped, `${path}: ${levels}`).toEqual([]);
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

/** The main sections, and how each page's heading reads on the Japanese site (#650). */
const SECTIONS = [
  ['/music', 'Music 歌'],
  ['/music/songs', 'Music 歌'],
  ['/talents', 'Talents タレント'],
  ['/lives', 'Lives ライブ'],
  ['/tags', 'Tags タグ'],
] as const;

test('the main sections have an English title with the Japanese word, in Archivo', async ({
  page,
}) => {
  for (const [path, name] of SECTIONS) {
    await open(page, `/ja${path}`);
    await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
    await expect(title(page), path).toHaveText(name);
    await expect(page.getByTestId('section-title')).toHaveCSS('font-family', /^archivo,/);
    await open(page, `/en${path}`);
    await expect(title(page), path).toHaveText(name.split(' ')[0]);
  }
});

/**
 * The font is asked for early only where such a title is.
 */
test('only the pages with such a title load its font', async ({ page }) => {
  const fontOf = async (path: string) => {
    await open(page, path);
    return page.evaluate(() =>
      [...document.fonts].some((it) => /^"?archivo"?$/.test(it.family) && it.status === 'loaded'),
    );
  };
  expect(await fontOf('/ja/music')).toBe(true);
  const preloads = async (path: string) => {
    const html = await (await page.request.get(path)).text();
    return new Set(html.match(/[\w./-]+-s\.p\.[\w-]+\.woff2/g));
  };
  const onTags = await preloads('/ja/tags');
  const onATag = await preloads('/ja/tags/collab');
  const extra = [...onTags].filter((file) => !onATag.has(file));
  expect(extra).toHaveLength(1);
  for (const path of ['/ja', '/ja/talents/pekora', '/ja/branches/jp']) {
    expect((await preloads(path)).has(extra[0]), path).toBe(false);
  }
});

/**
 * Until Archivo arrives the title is in another font. The width set for it
 * (`SectionTitle`) keeps the Japanese word and the switch where they will be.
 */
for (const lang of ['ja', 'en']) {
  for (const width of [320, 390, 1280]) {
    test(`/${lang}: the title and the switch fit, before and after the font, at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const [path] of SECTIONS) {
        await open(page, `/${lang}${path}`);
        const word = page.getByTestId('section-title');
        const places = () =>
          title(page).evaluate((heading) =>
            [heading, heading.children[1], heading.nextElementSibling].flatMap((it) => {
              const box = it?.getBoundingClientRect();
              return box ? [box.x, box.y, box.width, box.height] : [];
            }),
          );
        const row = await boxOf(title(page));
        expect(row.height, path).toBe(width === 1280 ? 68 : 46);

        // The room held is the word's own width. Linux rounds each letter to a whole pixel,
        // so there it can be off by half a pixel a letter.
        const rounding = Math.max(1, ((await word.textContent()) ?? '').length / 2);
        const [held, own] = await word.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return [element.getBoundingClientRect().width, range.getBoundingClientRect().width];
        });
        expect(Math.abs(held - own), `${path}: ${held} for ${own}`).toBeLessThan(rounding);

        // One row, except the talents' three words on a phone.
        const views = title(page).locator('xpath=following-sibling::nav');
        if ((await views.count()) > 0 && (path !== '/talents' || width === 1280)) {
          const frame = await boxOf(views);
          expect(frame.y + frame.height / 2, path).toBe(row.y + row.height / 2);
          expect(row.right, path).toBeLessThan(frame.x);
        }

        const after = await places();
        await word.evaluate((element) => {
          // What the page shows until then: its own list of fonts without the first.
          const [, ...rest] = getComputedStyle(element).fontFamily.split(', ');
          element.style.fontFamily = rest.join(', ');
        });
        await expect(word).toHaveCSS('font-family', '"archivo Fallback", sans-serif');
        const before = await places();
        // The word itself changes, but nothing beside it moves.
        for (const [index, value] of after.entries()) {
          expect(Math.abs(before[index] - value), `${path}, ${index}`).toBeLessThan(1);
        }
      }
    });
  }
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
