import { createServer, request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, type Page, test } from '@playwright/test';

import { ENDED_ACTIVITIES } from '../src/data/ended-activities';
import { HOLOLIVE_DATASET } from '../src/data/hololive';
import { TALENT_PICTURES } from '../src/data/talent-pictures';
import { normalizeForSearch } from '../src/domain/video/music';

/**
 * Smoke journeys for the `/talents` directory (epic #222, issue #224). Like the
 * music suite, e2e stays a thin smoke layer — the exhaustive matrix lives in
 * Vitest (`src/domain/talent/talent-directory.test.ts`, `talent-url.test.ts`) and the
 * Storybook play tests.
 *
 * Data-independence: CI seeds the demo dataset, so the roster size differs from
 * a local run against restored production data. Every assertion here holds in
 * both worlds: structural checks accept results-or-empty, and anything that
 * depends on *which* talents exist stays in unit/story tests. Three kinds of test are
 * different: the picture crops need everyone in the seed roster who has a picture,
 * and with `CI` set, someone who graduated or ended their activities must be there,
 * and so must the four in ASOBI★MAWARI-TAI!.
 *
 * The URL holds the search and the branch (a GET form and `<Link>`s), so each
 * interaction is proven by the URL it produces.
 */

type File = 'maxres' | 'sd' | 'hq';
type Answer = 'ok' | 'grey' | 'blocked';

const svg = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`;

/**
 * A 16:9 picture whose colours say where each point is: red grows from left to
 * right and green from top to bottom. A 4:3 file has blue bars, as YouTube's have
 * black ones.
 */
const map = (width: number, height: number) => {
  const picture = (width * 9) / 16;
  const fade = (id: string, end: string, to: string) =>
    `<linearGradient id="${id}" x1="0" y1="0" ${end}><stop stop-color="#000"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
  const rect = (fill: string, style = '') =>
    `<rect y="${(height - picture) / 2}" width="${width}" height="${picture}" fill="${fill}" style="${style}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs>${fade('x', 'x2="1" y2="0"', '#f00')}${fade('y', 'x2="0" y2="1"', '#0f0')}</defs><rect width="100%" height="100%" fill="#00f"/>${rect('url(#x)')}${rect('url(#y)', 'mix-blend-mode:screen')}</svg>`;
};

/** Answers for every video, and returns what was requested. */
async function servePictures(page: Page, answers: Record<File, Answer>, draw = svg) {
  const requests: string[] = [];
  await page.route('https://i.ytimg.com/**', async (route) => {
    const url = route.request().url();
    const file = (/(maxres|sd|hq)default/.exec(url)?.[1] ?? null) as File | null;
    if (!file) return route.abort();
    requests.push(url);
    if (answers[file] === 'blocked') return route.abort();
    const [width, height] =
      answers[file] === 'grey' ? [120, 90] : file === 'maxres' ? [1280, 720] : [640, 480];
    return route.fulfill({
      status: answers[file] === 'grey' ? 404 : 200,
      contentType: 'image/svg+xml',
      body: draw(width, height),
    });
  });
  return requests;
}

const ALL_OK: Record<File, Answer> = { maxres: 'ok', sd: 'ok', hq: 'ok' };

test.describe('Talents directory', () => {
  test('renders the heading, search form, branches and pictures', async ({ page }) => {
    // Without YouTube, every early picture would soon become a colour panel.
    await servePictures(page, ALL_OK);
    await page.goto('/en/talents');

    await expect(page.getByRole('heading', { name: 'Talents', level: 1 })).toBeVisible();
    await expect(page.getByTestId('talent-search-form')).toBeVisible();
    await expect(page.getByTestId('talent-branch-all')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('talent-directory-note')).toBeVisible();

    // "All" counts the active people: everyone outside the last section (#429).
    const cards = page
      .locator('main section:not(:has(#ended-activities))')
      .getByTestId(/^talent-card-/);
    await expect(page.getByTestId('talent-branch-all')).toHaveText(`All ${await cards.count()}`);

    // Only the first two rows load early, straight from YouTube.
    const images = page.locator('main ul img');
    const eager = await images.evaluateAll(
      (all) => all.filter((img) => (img as HTMLImageElement).loading === 'eager').length,
    );
    expect(eager).toBeGreaterThan(0);
    expect(eager).toBeLessThanOrEqual(12);
    const urls = await images.evaluateAll((all) => all.map((img) => img.getAttribute('src') ?? ''));
    expect(urls.filter((url) => !url.startsWith('https://i.ytimg.com/'))).toEqual([]);
  });

  for (const [lang, unit] of [
    ['ja', 'アソビ★まわり隊！'],
    ['en', 'ASOBI★MAWARI-TAI!'],
  ]) {
    test(`/${lang}/talents fits a 320px screen, with the longest unit name`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(`/${lang}/talents`);
      await expect(page.getByTestId('talent-directory-note')).toBeVisible();
      const cards = page.locator('[data-testid^="talent-card-"]');
      if (process.env.CI) await expect(cards.filter({ hasText: unit })).toHaveCount(4);
      const tooWide = await cards.evaluateAll((all) =>
        all.filter((card) => card.scrollWidth > card.clientWidth).map((card) => card.textContent),
      );
      expect(tooWide).toEqual([]);
    });
  }

  test('people who debuted on the same day are in the roster file order', async ({ page }) => {
    await servePictures(page, ALL_OK);
    await page.goto('/ja/talents');
    await expect(page.getByTestId('talent-directory-note')).toBeVisible();
    // By ID, these two would be the other way round.
    const pair = page.getByTestId(/^talent-card-(suzuna-tsuzuri|hyakuto-kyoko)$/);
    // CI seeds everyone. Elsewhere, they may not be in the database.
    if (process.env.CI || (await pair.count()) === 2) {
      await expect(pair).toContainText(['鈴鳴つづり', '百灯キョーコ']);
    }
  });

  test('a branch chip filters via the URL and toggles back off', async ({ page }) => {
    await page.goto('/en/talents');

    await page.getByTestId('talent-branch-JP').click();
    await expect(page).toHaveURL(/\/en\/talents\?branch=jp$/);
    await expect(page.getByTestId('talent-branch-JP')).toHaveAttribute('aria-current', 'true');

    // Selecting the active chip again clears the branch.
    await page.getByTestId('talent-branch-JP').click();
    await expect(page).toHaveURL(/\/en\/talents$/);
  });

  test('a query nothing matches shows the empty state, not a broken grid', async ({ page }) => {
    await page.goto('/en/talents?q=zzz-no-such-talent-e2e');

    await expect(page.getByTestId('talent-directory-empty')).toBeVisible();
    await expect(page.getByTestId('talent-clear-filters')).toBeVisible();
  });

  test('the nav reaches the directory and a card links into the talent page', async ({ page }) => {
    await page.goto('/en');
    await page.getByTestId('nav-talents').click();
    await expect(page).toHaveURL(/\/en\/talents$/);

    const card = page.getByTestId(/^talent-card-/).first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(page).toHaveURL(/\/en\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('the view links open the collaboration map and the activity view', async ({ page }) => {
    for (const view of ['collab', 'activity']) {
      await page.goto('/ja/talents');
      await page.getByTestId(`talent-view-${view}`).click();
      await expect(page).toHaveURL(new RegExp(`/ja/talents\\?view=${view}$`));
      await expect(page.getByTestId(`talent-view-${view}`)).toHaveAttribute('aria-current', 'true');
    }
  });

  for (const width of [320, 360, 390, 820, 1024, 1280]) {
    test(`fits the screen at ${width}px, with targets of at least 44px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const lang of ['ja', 'en']) {
        await page.goto(`/${lang}/talents`);
        const card = page.getByTestId(/^talent-card-/).first();
        await expect(card).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        const columns = await page
          .locator('main section ul')
          .first()
          .evaluate((ul) => getComputedStyle(ul).gridTemplateColumns.split(' ').length);
        expect(columns).toBe(width < 640 ? 3 : width < 1024 ? 4 : 6);

        const targets = page.locator(
          '[data-testid="talent-view-switch"] a, [data-testid^="talent-branch-"], [data-testid="talent-search-form"] button',
        );
        for (const box of await targets.evaluateAll((all) =>
          all.map((el) => {
            // A `focus-box` link is as wide as its text: what you tap is its `::before`.
            const box = el.getBoundingClientRect();
            const before = Number.parseFloat(getComputedStyle(el, '::before').width) || 0;
            return { width: Math.max(box.width, before), height: box.height };
          }),
        )) {
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
      }
    });
  }
});

/**
 * These work with whoever is in the database. The list says who belongs in the last
 * section, and the filters' counts say how many people there are. Unit tests check
 * the real list and the order inside a section. The same-day test above checks that
 * the page uses the roster file's order.
 *
 * Only with `CI` set, someone on the list must be there. CI seeds everyone, so
 * otherwise the page has lost them. Elsewhere, the database may have none of them.
 */
test.describe('Talents directory: graduated or no longer active', () => {
  // Each test opens three or four whole lists, which is slow on a busy computer.
  test.describe.configure({ timeout: 60_000 });

  const ENDED = new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId));
  const BRANCHES = ['JP', 'EN', 'ID'];
  const HEADINGS = { ja: '卒業・活動終了', en: 'Graduated or no longer active' };
  type Lang = keyof typeof HEADINGS;

  /** Opens the list and waits for it, or for the message that nobody matches. */
  async function open(page: Page, path: string) {
    await servePictures(page, ALL_OK);
    await page.goto(path);
    await loaded(page);
  }
  const loaded = (page: Page) =>
    expect(
      page.getByTestId('talent-directory-note').or(page.getByTestId('talent-directory-empty')),
    ).toBeVisible();

  const expectSomeoneInCI = (ids: string[]) => {
    if (process.env.CI) expect(ids, 'people on the list').not.toEqual([]);
  };

  const filterCount = async (page: Page, name: string) =>
    Number((await page.getByTestId(`talent-branch-${name}`).innerText()).match(/\d+/)?.[0]);

  /**
   * Each section's heading and its talents' IDs, after checking what is always true:
   * the order of the sections, their counts, who is in the last one, that nobody is
   * missing or shown twice, and that people can see it all.
   */
  async function checkedSections(page: Page, lang: Lang, filter: string) {
    const sections = await page.locator('main section').evaluateAll((all) =>
      all.map((section) => ({
        // A branch's heading is a link (#651).
        heading:
          (section.querySelector('h2 > a') ?? section.querySelector('h2'))?.firstChild
            ?.textContent ?? '',
        count: Number(
          section
            .querySelector('[data-testid="talent-section-count"]')
            ?.textContent?.match(/\d+/)?.[0],
        ),
        ids: [...section.querySelectorAll<HTMLElement>('[data-testid^="talent-card-"]')].map(
          (card) => card.dataset.testid?.replace('talent-card-', '') ?? '',
        ),
      })),
    );
    const headings = sections.map(({ heading }) => heading);
    const order = [...BRANCHES, HEADINGS[lang]];
    expect(headings).toEqual(order.filter((heading) => headings.includes(heading)));
    for (const { heading, count, ids } of sections) {
      expect(ids.length, heading).toBeGreaterThan(0);
      expect(count, heading).toBe(ids.length);
      const isLast = heading === HEADINGS[lang];
      expect(
        ids.filter((id) => ENDED.has(id) !== isLast),
        `in the wrong section: ${heading}`,
      ).toEqual([]);
    }
    const shown = sections.flatMap(({ ids }) => ids);
    expect(new Set(shown).size).toBe(shown.length);
    // The filter counts the active people, as the branch headings do (#429).
    const active = sections.filter(({ heading }) => heading !== HEADINGS[lang]);
    expect(await filterCount(page, filter)).toBe(active.flatMap(({ ids }) => ids).length);

    // Every heading, its number and every card.
    const parts = page
      .locator('main section')
      .locator('h2, [data-testid="talent-section-count"], [data-testid^="talent-card-"]');
    await expect(parts.filter({ visible: true })).toHaveCount(sections.length * 2 + shown.length);
    // To Playwright, something see-through is visible.
    await expect
      .poll(() =>
        parts.evaluateAll(
          (all) => all.filter((part) => !part.checkVisibility({ checkOpacity: true })).length,
        ),
      )
      .toBe(0);
    // So is something cut off by a parent with no height. Scrolling is slow, so this
    // only looks at the last section on the page.
    if (sections.length > 0) {
      const last = page.locator('main section').last();
      for (const part of [last.locator('h2'), last.getByTestId(/^talent-card-/).last()]) {
        await part.scrollIntoViewIfNeeded();
        await expect(part).toBeInViewport();
      }
    }
    return sections;
  }
  /** The name on each card, by ID. */
  const cardNames = async (page: Page) =>
    new Map(
      await page.locator('main [data-testid^="talent-card-"]').evaluateAll((all) =>
        all.map((card): [string, string] => [
          (card as HTMLElement).dataset.testid?.replace('talent-card-', '') ?? '',
          // The picture comes first, then the name and the generation.
          card.lastElementChild?.firstElementChild?.textContent ?? '',
        ]),
      ),
    );
  type Sections = Awaited<ReturnType<typeof checkedSections>>;
  const idsIn = (sections: Sections, heading: string) =>
    sections.find((section) => section.heading === heading)?.ids ?? [];

  for (const lang of ['ja', 'en'] as const) {
    test(`comes last in ${lang}, and follows the branch filter`, async ({ page }) => {
      await open(page, `/${lang}/talents`);
      const all = await checkedSections(page, lang, 'all');
      expectSomeoneInCI(idsIn(all, HEADINGS[lang]));
      const counts = new Map<string, number>();
      for (const branch of BRANCHES) counts.set(branch, await filterCount(page, branch));

      // Each filter shows its own section, and its own part of the last one. In
      // order, those parts make up the whole last section.
      const ended: string[] = [];
      for (const branch of BRANCHES) {
        await open(page, `/${lang}/talents?branch=${branch.toLowerCase()}`);
        const filtered = await checkedSections(page, lang, branch);
        expect(idsIn(filtered, branch)).toHaveLength(counts.get(branch) ?? -1);
        expect(filtered.map(({ heading }) => heading)).toEqual(
          [branch, HEADINGS[lang]].filter((heading) => idsIn(filtered, heading).length > 0),
        );
        expect(idsIn(filtered, branch)).toEqual(idsIn(all, branch));
        ended.push(...idsIn(filtered, HEADINGS[lang]));
      }
      expect(ended).toEqual(idsIn(all, HEADINGS[lang]));
    });

    test(`can be the only section with results in ${lang}`, async ({ page }) => {
      // The search looks at the names in both languages, but a card shows only one.
      await open(page, `/${lang === 'ja' ? 'en' : 'ja'}/talents`);
      const otherNames = await cardNames(page);
      await open(page, `/${lang}/talents`);
      const names = await cardNames(page);
      const nameOf = (id: string) => names.get(id) ?? '';
      const matches = (text: string) =>
        [...names.keys()].filter((id) =>
          [nameOf(id), otherNames.get(id) ?? ''].some((name) =>
            normalizeForSearch(name).includes(normalizeForSearch(text)),
          ),
        );

      // From every card, not just the last section, which could be missing by mistake.
      // Their name must find only people on the list.
      const ids = [...names.keys()].filter(
        (id) => ENDED.has(id) && matches(nameOf(id)).every((match) => ENDED.has(match)),
      );
      expectSomeoneInCI(ids);
      test.skip(ids.length === 0, 'this database has nobody on the list to search for');
      const [id] = ids;
      const name = nameOf(id);
      const expected = matches(name);

      await page.getByTestId('talent-search-input').fill(name);
      await page
        .getByTestId('talent-search-form')
        .getByRole('button', { name: { ja: '検索', en: 'Search' }[lang], exact: true })
        .click();
      await expect(page).toHaveURL(/\?q=/);
      await loaded(page);

      const sections = await checkedSections(page, lang, 'all');
      expect(sections.map(({ heading }) => heading)).toEqual([HEADINGS[lang]]);
      expect([...sections[0].ids].sort()).toEqual([...expected].sort());
      // The tabs count active talents only, so all say 0, and a note says where the
      // results are (#429).
      for (const branch of BRANCHES) {
        expect(await filterCount(page, branch), branch).toBe(0);
      }
      await expect(page.getByTestId('talent-only-ended')).toContainText(
        expected.length === 1
          ? { ja: '「卒業・活動終了」に1人', en: '1 in Graduated or no longer active' }[lang]
          : {
              ja: `「卒業・活動終了」に${expected.length}人`,
              en: `${expected.length} in Graduated`,
            }[lang],
      );
      await expect(page.getByTestId('talent-directory-empty')).toHaveCount(0);
      // The first rows load early, even in the last section.
      if (TALENT_PICTURES.some((picture) => picture.talentId === id)) {
        await expect(page.getByTestId(`talent-card-${id}`).locator('img')).toHaveAttribute(
          'loading',
          'eager',
        );
      }
    });
  }
});

/**
 * Only a real browser chooses a file, so these replace YouTube's host. They follow
 * the first picture, which always loads early.
 */
test.describe('Talents directory pictures', () => {
  const PHONE = { width: 390, height: 844 };
  const PC = { width: 1280, height: 800 };
  /** Time for late or repeated requests. The network being idle once doesn't rule them out. */
  const settle = (page: Page) => page.waitForTimeout(1000);

  const firstCard = (page: Page) => page.getByTestId(/^talent-card-/).first();
  const shown = (page: Page) =>
    firstCard(page)
      .locator('img')
      .evaluate((img: HTMLImageElement) =>
        img.complete && img.naturalWidth > 120
          ? /(maxres|sd|hq)default/.exec(img.currentSrc)?.[1]
          : 'none',
      );
  const count = (requests: string[], file: File) =>
    requests.filter((url) => url.includes(`${file}default`)).length;

  for (const [size, file, others] of [
    [PHONE, 'sd', ['maxres', 'hq']],
    [{ width: 639, height: 844 }, 'sd', ['maxres', 'hq']],
    [{ width: 640, height: 844 }, 'maxres', ['sd', 'hq']],
    [PC, 'maxres', ['sd', 'hq']],
  ] as const) {
    test(`at ${size.width}px only ${file} is downloaded, once for each picture`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      const requests = await servePictures(page, { maxres: 'ok', sd: 'ok', hq: 'ok' });
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe(file);
      await page.getByTestId('talent-directory-note').scrollIntoViewIfNeeded();
      await settle(page);

      expect(count(requests, file)).toBe(new Set(requests).size);
      for (const other of others) expect(count(requests, other)).toBe(0);
    });
  }

  test('each width keeps its own file when the window is resized', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await servePictures(page, { maxres: 'ok', sd: 'ok', hq: 'ok' });
    await page.goto('/en/talents');
    await expect.poll(() => shown(page)).toBe('sd');
    await page.setViewportSize(PC);
    await expect.poll(() => shown(page)).toBe('maxres');
    await page.setViewportSize(PHONE);
    await expect.poll(() => shown(page)).toBe('sd');
  });

  test('a grey file is replaced when the width changed on another page', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await servePictures(page, { maxres: 'grey', sd: 'ok', hq: 'ok' });
    await page.goto('/en/talents');
    await expect.poll(() => shown(page)).toBe('sd');

    // Next keeps the list, hidden, while another page is open.
    await firstCard(page).click();
    await expect(page).toHaveURL(/\/en\/talents\/[^/?]+$/);
    await expect(firstCard(page)).toBeHidden();
    await page.setViewportSize(PC);
    await settle(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/en\/talents$/);
    await expect(firstCard(page)).toBeVisible();
    await settle(page);
    await expect.poll(() => shown(page)).toBe('sd');
  });

  for (const broken of ['grey', 'blocked'] as const) {
    test(`a ${broken} largest file falls back, at first or after a resize`, async ({ page }) => {
      const requests = await servePictures(page, { maxres: broken, sd: 'ok', hq: 'ok' });
      await page.setViewportSize(PHONE);
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe('sd');
      await page.setViewportSize(PC);
      await expect.poll(() => count(requests, 'maxres')).toBeGreaterThan(0);
      await expect.poll(() => shown(page)).toBe('sd');

      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe('sd');
      await page.setViewportSize(PHONE);
      await expect.poll(() => shown(page)).toBe('sd');
    });

    test(`a ${broken} phone file falls back, at first or after a resize`, async ({ page }) => {
      const requests = await servePictures(page, { maxres: 'ok', sd: broken, hq: 'ok' });
      await page.setViewportSize(PHONE);
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe('hq');
      await page.setViewportSize(PC);
      await expect.poll(() => shown(page)).toBe('maxres');
      await page.setViewportSize(PHONE);
      await expect.poll(() => shown(page)).toBe('hq');

      requests.length = 0;
      await page.setViewportSize(PC);
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe('maxres');
      await page.setViewportSize(PHONE);
      await expect.poll(() => count(requests, 'sd')).toBeGreaterThan(0);
      await expect.poll(() => shown(page)).toBe('hq');
    });

    for (const size of [PHONE, PC]) {
      test(`all ${broken} at ${size.width}px ends in the colour panel, without a loop`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const requests = await servePictures(page, { maxres: broken, sd: broken, hq: broken });
        await page.goto('/en/talents');
        const panel = firstCard(page).getByTestId('talent-colour-panel');
        await expect(panel).toBeVisible();
        await settle(page);

        // `next/image` asks once more for a file that failed before hydration.
        const times = new Map<string, number>();
        for (const url of requests) times.set(url, (times.get(url) ?? 0) + 1);
        expect(Math.max(...times.values())).toBeLessThanOrEqual(2);

        const before = requests.filter((url) => times.has(url)).length;
        await page.setViewportSize(size === PHONE ? PC : PHONE);
        await settle(page);
        await expect(panel).toBeVisible();
        expect(requests.filter((url) => times.has(url)).length).toBe(before);
      });
    }
  }

  for (const [size, file, answers] of [
    [PHONE, 'sd', ALL_OK],
    [PC, 'maxres', ALL_OK],
    // A 4:3 file with bars, in the 3:4 box.
    [PC, 'sd', { ...ALL_OK, maxres: 'grey' }],
  ] as const) {
    test(`every box and nine points in it match the crop at ${size.width}px, with ${file}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await servePictures(page, answers, map);
      await page.goto('/en/talents');
      await expect.poll(() => shown(page)).toBe(file);

      // Everyone with a picture who is in the roster, whatever the page shows.
      const roster = new Set(HOLOLIVE_DATASET.talents.map((talent) => talent.id));
      const expected = TALENT_PICTURES.filter(({ talentId }) => roster.has(talentId));
      expect(expected.length).toBeGreaterThan(0);
      const ids = expected.map(({ talentId }) => talentId);

      // Scroll to the lazy pictures that are still missing, one after another, until
      // every one is drawn. Scrolling at a fixed speed can pass some too quickly.
      let round = 0;
      const missing = () =>
        page.evaluate(
          async ({ all, turn, name }) => {
            const bad: string[] = [];
            for (const id of all) {
              const img = document.querySelector<HTMLImageElement>(
                `[data-testid="talent-card-${id}"] [data-testid^="video-art-"] img`,
              );
              if (!img?.complete || img.naturalWidth <= 120 || !img.currentSrc.includes(name)) {
                bad.push(id);
              } else await img.decode();
            }
            const next = bad[turn % bad.length];
            document.querySelector(`[data-testid="talent-card-${next}"]`)?.scrollIntoView();
            return bad;
          },
          { all: ids, turn: round++, name: `${file}default` },
        );
      await expect.poll(missing, { intervals: [50], timeout: 10_000 }).toEqual([]);
      await page.evaluate(() => window.scrollTo(0, 0));

      const boxes = await page.evaluate(
        (all) =>
          all.map((id) => {
            const card = document.querySelector(`[data-testid="talent-card-${id}"]`);
            const art = card?.querySelector('[data-testid^="video-art-"]');
            const own = art?.getBoundingClientRect() as DOMRect;
            const frame = art?.querySelector('img')?.getBoundingClientRect() as DOMRect;
            return {
              box: { x: own.x + scrollX, y: own.y + scrollY, width: own.width, height: own.height },
              // The part that shows, in pixels of the 1280x720 picture.
              x: ((own.left - frame.left) / frame.width) * 1280,
              y: ((own.top - frame.top) / frame.height) * 720,
              width: (own.width / frame.width) * 1280,
              height: (own.height / frame.height) * 720,
            };
          }),
        ids,
      );

      const shot = (await page.screenshot({ fullPage: true })).toString('base64');
      const SHARES = [0.1, 0.5, 0.9];
      const pixels = await page.evaluate(
        async ({ shot, areas, shares }) => {
          const bytes = Uint8Array.from(atob(shot), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
          context.drawImage(bitmap, 0, 0);
          return areas.map((area) =>
            shares.flatMap((down) =>
              shares.map((across) => {
                const x = Math.floor(area.x + area.width * across);
                const y = Math.floor(area.y + area.height * down);
                return [...context.getImageData(x, y, 1, 1).data];
              }),
            ),
          );
        },
        { shot, areas: boxes.map(({ box }) => box), shares: SHARES },
      );

      let different = 0;
      for (const [index, { talentId, crop }] of expected.entries()) {
        const near = (actual: number, wanted: number, within: number, what: string) =>
          expect(Math.abs(actual - wanted), `${talentId} ${what}`).toBeLessThan(within);
        const top = size === PHONE ? crop.squareY : crop.y;
        const cropHeight = size === PHONE ? crop.width : (crop.width * 4) / 3;

        // Within 2 of the picture's pixels: boxes are rounded to 1/64px.
        const place = boxes[index];
        near(place.x, crop.x, 2, 'x');
        near(place.y, top, 2, 'y');
        near(place.width, crop.width, 2, 'width');
        near(place.height, cropHeight, 2, 'height');

        // Each colour step is 5px across or 2.8px down, and a point can be off by one
        // screen pixel, which is up to 4.2px of the picture.
        for (const [point, [red, green, blue]] of pixels[index].entries()) {
          const across = SHARES[point % SHARES.length];
          const down = SHARES[Math.floor(point / SHARES.length)];
          const what = `at ${across}, ${down}`;
          expect(blue, `${talentId} ${what}: a bar shows`).toBeLessThan(20);
          near((red / 255) * 1280, crop.x + crop.width * across, 12, `across ${what}`);
          near((green / 255) * 720, top + cropHeight * down, 10, `down ${what}`);
        }
        if (Math.abs(crop.squareY - crop.y) > 10) different += 1;
      }
      // Otherwise swapping `y` and `squareY` would go unnoticed.
      expect(different).toBeGreaterThan(0);
    });
  }
});

/**
 * Serves the app on another port, but holds back everything that streams in after
 * the prerendered part of `path` until `release` is called.
 */
async function holdStream(baseURL: string, path: string) {
  const target = new URL(baseURL);
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const server = createServer((incoming, outgoing) => {
    const upstream = httpRequest(
      {
        hostname: target.hostname,
        port: target.port,
        path: incoming.url,
        method: incoming.method,
        // Uncompressed, so the HTML can be split.
        headers: { ...incoming.headers, host: target.host, 'accept-encoding': 'identity' },
      },
      async (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        if (incoming.url !== path || incoming.headers.rsc) {
          response.pipe(outgoing);
          return;
        }
        const chunks: Buffer[] = [];
        for await (const chunk of response) chunks.push(chunk as Buffer);
        const html = Buffer.concat(chunks);
        // React puts each streamed part in a hidden element with an ID like this.
        const split = html.indexOf('<div hidden id="S:');
        outgoing.write(html.subarray(0, Math.max(split, 0)));
        await released;
        outgoing.end(html.subarray(Math.max(split, 0)));
      },
    );
    upstream.on('error', () => outgoing.destroy());
    incoming.pipe(upstream);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`,
    release,
    close: () => {
      release();
      server.closeAllConnections();
      server.close();
    },
  };
}

test.describe('Talents directory while the page streams in', () => {
  const LABELS = ['Directory', 'Collaborations', 'Activity'];

  for (const [path, view] of [
    ['/en/talents', 'roster'],
    ['/en/talents?view=collab', 'collab'],
  ]) {
    test(`nothing in ${path} can lose focus, and the view links don't move`, async ({
      page,
      baseURL,
    }) => {
      const held = await holdStream(baseURL as string, path);
      try {
        await page.goto(held.url, { waitUntil: 'commit' });
        const main = page.locator('main');
        for (const label of LABELS) {
          await expect(main.getByText(label, { exact: true })).toBeVisible();
        }
        await expect(page.getByTestId('talent-view-switch')).toHaveCount(0);
        // The labels can be in the page before its styles, which name their font.
        // A stylesheet has no `sheet` until it has loaded.
        await page.waitForFunction(() => {
          const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
          return links.length > 0 && links.every((link) => link.sheet);
        });
        const places = async () => {
          // Text is a little narrower until its web font arrives. `fonts.ready` can
          // resolve before the browser has asked for that font, so ask for it here.
          // Only the first family: `next/font` adds a fallback made from the
          // computer's own Arial. Linux may not have it, and then asking for the
          // whole list fails, even though the web font is fine.
          const font = await main.evaluate(async (el, text) => {
            const { fontWeight, fontSize, fontFamily } = getComputedStyle(el);
            const family = fontFamily.split(',')[0].trim();
            try {
              const faces = await document.fonts.load(`${fontWeight} ${fontSize} ${family}`, text);
              if (faces.length === 0) return `${family} isn't a web font on this page`;
            } catch (error) {
              return `${family} didn't load: ${error}`;
            }
            await new Promise((resolve) => requestAnimationFrame(resolve));
            return 'loaded';
          }, LABELS.join(''));
          expect(font, "the labels' web font").toBe('loaded');
          return Promise.all(
            LABELS.map(async (label) => {
              const box = await main
                .getByText(label, { exact: true })
                .filter({ visible: true })
                .first()
                .boundingBox();
              return box && [box.x, box.y, box.width, box.height].map(Math.round);
            }),
          );
        };
        const before = await places();

        // Nothing that is about to be replaced can be focused or read out.
        await expect(main.locator('a, button, input, [tabindex]')).toHaveCount(0);
        await expect(main.getByRole('navigation')).toHaveCount(0);
        const readOut = await main.ariaSnapshot();
        for (const label of LABELS) expect(readOut).not.toContain(label);

        held.release();
        const links = page.getByTestId('talent-view-switch').getByRole('link');
        await expect(links).toHaveCount(3);
        await expect(
          main.getByRole('navigation', { name: 'Choose how to view the roster' }),
        ).toHaveCount(1);
        await expect(page.getByTestId(`talent-view-${view}`)).toHaveAttribute(
          'aria-current',
          'true',
        );
        await expect(page.locator('[data-testid="talent-view-switch"] [aria-current]')).toHaveCount(
          1,
        );
        // The same check finds them now, so it can tell when they're read out.
        const readOutNow = await main.ariaSnapshot();
        for (const label of LABELS) expect(readOutNow).toContain(label);
        expect(await places()).toEqual(before);
      } finally {
        held.close();
      }
    });
  }
});

test.describe('Talents directory focus in forced colours', () => {
  for (const kind of ['picture', 'colour panel'] as const) {
    test(`both lines go all the way round a card with a ${kind}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.emulateMedia({ forcedColors: 'active' });
      const answer = kind === 'picture' ? 'ok' : 'blocked';
      await servePictures(page, { maxres: answer, sd: answer, hq: answer });
      await page.goto('/en/talents');
      const card = page.getByTestId(/^talent-card-/).nth(1);
      // Nothing can take the focus until the streamed page is shown.
      await expect(card).toBeVisible();
      if (kind === 'picture') {
        await expect
          .poll(() => card.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
          .toBe(1280);
      } else {
        await expect(card.getByTestId('talent-colour-panel')).toBeVisible();
      }

      // From the keyboard, so `:focus-visible` applies.
      await page
        .getByTestId(/^talent-card-/)
        .first()
        .focus();
      await page.keyboard.press('Tab');
      await expect(card).toBeFocused();

      const box = await card.boundingBox();
      if (!box) throw new Error('no card');
      const shot = (await page.screenshot()).toString('base64');
      // Points along each side, 1px (the outline) and 3px (the border) from the edge.
      const colours = await page.evaluate(
        async ({ shot, box }) => {
          const bytes = Uint8Array.from(atob(shot), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
          context.drawImage(bitmap, 0, 0);
          const at = (x: number, y: number) =>
            context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data.join();
          return [1, 3].map((inset) => {
            const found = new Set<string>();
            for (let share = 0.1; share < 0.95; share += 0.1) {
              const x = box.x + box.width * share;
              const y = box.y + box.height * share;
              found.add(at(x, box.y + inset));
              found.add(at(x, box.y + box.height - inset));
              found.add(at(box.x + inset, y));
              found.add(at(box.x + box.width - inset, y));
            }
            return [...found];
          });
        },
        { shot, box },
      );
      const [outline, border] = colours;
      expect(outline).toHaveLength(1);
      expect(border).toHaveLength(1);
      expect(outline[0]).not.toBe(border[0]);
    });
  }
});

test('Fubuki is in the lists of both groups, and once in the whole list (#654)', async ({
  page,
}) => {
  for (const group of ['gen1', 'gamers']) {
    await page.goto(`/ja/talents?group=${group}`);
    const card = page.getByTestId('talent-group-members').getByTestId('talent-card-fubuki');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('JP 1期生・ゲーマーズ');
  }
  await page.goto('/ja/talents');
  await expect(page.getByTestId('talent-card-fubuki')).toHaveCount(1);

  await page.goto('/ja/talents/fubuki');
  await expect(page.getByTestId('talent-unit-link')).toHaveText(['1期生', 'ゲーマーズ']);
});
