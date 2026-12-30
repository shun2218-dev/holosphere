import { expect, type Page, test } from '@playwright/test';

/**
 * Waits for a smooth scroll to end: the section named by the address is at the page's
 * scroll padding (or the page can't scroll further), and the window has stopped.
 */
const scrollEnds = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        // Next writes `#recent#recent` when a link to another page is followed again.
        const id = decodeURIComponent(window.location.hash.split('#')[1] ?? '');
        const main = [...document.querySelectorAll('main')].find(
          (m) => m.getClientRects().length > 0,
        );
        const read = () => main?.querySelector(`[id="${id}"]`)?.getBoundingClientRect().top;
        const top = read();
        if (top === undefined) return false;
        // A few frames in the same place.
        for (let i = 0; i < 5; i++) {
          await new Promise(requestAnimationFrame);
          if (read() !== top) return false;
        }
        const root = document.documentElement;
        const padding = Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
        const atEnd = window.scrollY + window.innerHeight >= root.scrollHeight - 2;
        return Math.abs(top - padding) < 2 || (atEnd && top > padding);
      }),
    )
    .toBe(true);

/** Until React has hydrated the table of contents, a click is the browser's own jump. */
const tocHydrated = (page: Page) =>
  page.waitForFunction(() => {
    const link = document.querySelector('[data-testid="talent-toc-moments"]');
    return link !== null && Object.keys(link).some((key) => key.startsWith('__reactProps'));
  });

test.describe('Talent Detail — the frame (#385)', () => {
  test('a shared channel’s videos are on both pages, a solo one only on its talent’s (#532)', async ({
    page,
  }) => {
    // Seeded: `s-016` is of both, and saved under Fuwawa; `s-017` is Mococo's alone.
    for (const [talent, partner, own] of [
      ['mococo-abyssgard', 'fuwawa-abyssgard', ['s-017', 's-016']],
      ['fuwawa-abyssgard', 'mococo-abyssgard', ['s-016']],
    ] as const) {
      await page.goto(`/en/talents/${talent}`);
      await expect(page.getByTestId('talent-channel-note')).toContainText(
        'Fuwawa Abyssgard and Mococo Abyssgard share one YouTube channel.',
      );
      const links = page.getByTestId('recent-videos').locator('a[href*="watch?v="]');
      const ids = await links.evaluateAll((all) =>
        all.map((link) => new URL((link as HTMLAnchorElement).href).searchParams.get('v')),
      );
      expect([...new Set(ids)]).toEqual(own);
      // Not each other's collab partner, and the note under the intro says why (#541).
      await expect(page.getByTestId('talent-intro-note')).toHaveText(
        "Fuwawa Abyssgard and Mococo Abyssgard share one channel, so streams they do together aren't counted as collabs.",
      );
      await expect(page.getByTestId(`collaborator-${partner}`)).toHaveCount(0);
      await expect(page.getByTestId(`summary-collaborator-${partner}`)).toHaveCount(0);

      // Nor on the collab map, which has the same note.
      await page.goto(`/en/talents?view=collab&talent=${talent}`);
      await expect(page.getByTestId('collab-ego-partners-note')).toHaveText(
        "Fuwawa Abyssgard and Mococo Abyssgard share one channel, so streams they do together aren't counted as collabs.",
      );
      await expect(page.getByTestId(`collab-ego-partner-${partner}`)).toHaveCount(0);
    }

    await page.goto('/en/tags/fuwamoco-morning');
    await expect(page.getByTestId('tag-summary')).toHaveText('1 stream, 2 hosts');
  });

  test('a talent with videos gets the table of contents, the summary and the sections', async ({
    page,
  }) => {
    // Seeded: Pekora hosts a Minecraft collab with Marine, Noel and Flare (`s-001`).
    await page.goto('/en/talents/pekora');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Desktop Chrome (1280px) is `lg`: the summary column, not the phone's numbers.
    const summary = page.getByTestId('talent-summary');
    await expect(summary).toBeVisible();
    await expect(page.getByTestId('talent-stat-row')).toBeHidden();
    await expect(page.getByTestId('talent-data-note')).toContainText('Videos imported up to');
    await expect(summary.getByTestId('summary-collaborator-marine')).toBeVisible();
    // The CI seed has no view readings, so `talent_growth` is empty. Pekora hosts videos,
    // so the number says it is being collected, and the note says why (#427).
    await expect(summary.getByRole('definition').first()).toHaveText('Collecting');
    await expect(summary.getByTestId('talent-stats-note')).toHaveText(
      'Gains show once there are view totals for two days.',
    );

    // The sections a talent with this seed always has, each linked from the table of
    // contents. Named, so the test fails if a section and its link disappear together.
    const toc = page.getByTestId('talent-toc');
    for (const [id, label] of [
      ['songs', 'Songs'],
      ['lives', 'Lives'],
      ['views', 'Views'],
      ['moments', 'Big moments'],
      ['recent', 'Recent videos'],
      ['direction', 'What they stream'],
      ['games', 'Games'],
      ['collab', 'Collabs'],
    ]) {
      await expect(toc.getByRole('link', { name: label, exact: true })).toHaveAttribute(
        'href',
        `#${id}`,
      );
      await expect(page.locator(`section#${id}`)).toHaveCount(1);
    }
    // No songs in the seed, and no year with 10 videos: both sections say so (#529).
    await expect(page.locator('section#songs')).toContainText(
      'No covers, original songs or karaoke streams yet, apart from any Shorts.',
    );
    await expect(page.locator('section#direction')).toContainText(
      'There is no year with 10 or more videos yet',
    );

    // The views section shows its empty state until the rollup has points.
    const views = page.locator('section#views');
    await expect(views.getByRole('heading', { level: 2, name: 'Views' })).toBeVisible();
    const viewsEmpty = views.getByTestId('talent-views-empty');
    await expect(viewsEmpty).toContainText('Not enough readings yet');
    // No reading at all: no date for the chart's one day, only what a gain needs.
    await expect(viewsEmpty).toContainText(
      /A gain is the difference between the view totals of two days\. Weekly bars appear here once there are two days \(debuted .+\)\./,
    );
    // The seeded DB carries no milestones or replay: the moments list (#387) says so in one line.
    const moments = page.locator('section#moments');
    await expect(moments.getByTestId('talent-moments-empty')).toBeVisible();
    // The seed tags `minecraft` in lower case; the games list shows the synonym seed's
    // spelling, `Minecraft`, and links to that tag's page (#383).
    await expect(page.locator('section#games').getByTestId('top-game-Minecraft')).toHaveText(
      /^Minecraft/,
    );

    // #388: recent videos as pictures, games and collaborators as plain links.
    await expect(page.locator('section#recent').getByTestId('recent-videos')).toBeVisible();
    await expect(page.getByTestId('top-game-Minecraft')).toHaveAttribute(
      'href',
      '/en/tags/Minecraft',
    );
    // Each collaborator links to the streams the two were both in (#400).
    await expect(page.locator('section#collab').getByTestId('collaborator-marine')).toHaveAttribute(
      'href',
      '/en/talents/pekora/with/marine',
    );
    // The stacked chart is only on `/tags`.
    await expect(page.getByTestId('category-trends')).toHaveCount(0);
    // No boxed cards in these sections.
    for (const id of ['recent', 'direction', 'games', 'collab']) {
      await expect(page.locator(`section#${id} article`)).toHaveCount(0);
    }
    // Each section is named by its heading.
    await expect(page.getByRole('region', { name: 'Recent videos' })).toHaveAttribute(
      'id',
      'recent',
    );
    await expect(
      page.getByRole('region', { name: 'Talents they stream with most' }),
    ).toHaveAttribute('id', 'collab');

    // Scrolled down, the table of contents stays at the top of the window.
    await page.mouse.wheel(0, 3000);
    await expect
      .poll(async () => (await toc.boundingBox())?.y ?? Number.NaN)
      .toBeLessThanOrEqual(1);
    await expect(toc).toBeInViewport();

    // Following a link puts its section just under the table of contents: not behind
    // it, and not far below. A section in the middle of the page, so the browser
    // can scroll it all the way up and the page's scroll padding decides where it stops.
    await toc.getByRole('link', { name: 'Big moments' }).click();
    await expect(page).toHaveURL(/#moments$/);
    // The gap between the bottom of the table of contents and the top of the section.
    const gap = async () => {
      const tocBox = await toc.boundingBox();
      const sectionBox = await moments.boundingBox();
      return tocBox && sectionBox ? sectionBox.y - (tocBox.y + tocBox.height) : Number.NaN;
    };
    await scrollEnds(page);
    const settled = await gap();
    expect(settled).toBeGreaterThanOrEqual(0);
    expect(settled).toBeLessThan(40);
  });

  /** Records the window's place at every scroll event from now on. */
  const recordScroll = (page: Page) =>
    page.evaluate(() => {
      const places: number[] = [];
      Object.assign(window, { places });
      window.addEventListener('scroll', () => places.push(window.scrollY));
    });
  const recorded = (page: Page) =>
    page.evaluate(() => (window as unknown as { places: number[] }).places);

  test('a jump inside the page is smooth; back is at once, to where the reader was (#548)', async ({
    page,
  }) => {
    await page.goto('/en/talents/pekora');
    const toc = page.getByTestId('talent-toc');
    await expect(page.locator('#moments-heading')).toBeVisible();
    await tocHydrated(page);
    await recordScroll(page);
    const start = await page.evaluate(() => window.scrollY);
    await toc.getByRole('link', { name: 'Big moments' }).click();
    await scrollEnds(page);
    // Seen on the way: a busy computer draws few steps, but a jump at once has none.
    const end = await page.evaluate(() => window.scrollY);
    const way = (await recorded(page)).map((y) => (y - start) / (end - start));
    expect(way.filter((part) => part > 0.02 && part < 0.95).length).toBeGreaterThan(0);
    await expect(page.locator('section#moments')).toBeFocused();

    // Somewhere else on the page, then another page, and back.
    const place = await page.evaluate(() => {
      window.scrollTo(0, 200);
      return window.scrollY;
    });
    // From the page itself: Playwright's own click would scroll up to the link first.
    await page
      .locator('header')
      .first()
      .getByRole('link', { name: 'Talents' })
      .first()
      .evaluate((link: HTMLElement) => link.click());
    await expect(page).toHaveURL(/\/en\/talents$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Talents' })).toBeVisible();
    await page.evaluate(() => (window as unknown as { places: number[] }).places.splice(0));
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Usada Pekora' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(place);
    // No places in between: at the top, or already there.
    expect((await recorded(page)).filter((y) => y !== 0 && y !== place)).toEqual([]);
  });

  for (const reload of [false, true]) {
    test(`a link to a section works on a page opened for the first time, from a scrolled page${reload ? ', after a reload' : ''} (#584)`, async ({
      page,
    }) => {
      // Next has the talent page's prerendered part after this, which is where it went wrong.
      const prefetched = () =>
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === '/en/talents/pekora' &&
            !!response.request().headers()['next-router-segment-prefetch']?.endsWith('/__PAGE__'),
        );
      let shell = prefetched();
      await page.goto('/en/talents/pekora/music');
      await (await shell).finished();
      if (reload) {
        shell = prefetched();
        await page.reload();
        await (await shell).finished();
      }
      const recent = page.locator('a[href="/en/talents/pekora#recent"]:visible');
      await expect(recent).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 150));
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      // From the page itself: Playwright's own click could scroll first.
      await recent.evaluate((link: HTMLElement) => link.click());
      await expect(
        page.getByRole('heading', { level: 1, name: 'Usada Pekora', exact: true }),
      ).toBeVisible();
      await expect(page.locator('section#recent')).toBeInViewport();
      await scrollEnds(page);
    });
  }

  test('a link to a section works on a page Next kept hidden, and back still keeps the place (#548)', async ({
    page,
  }) => {
    await page.goto('/en/talents/pekora/music');
    const recent = page.locator('a[href="/en/talents/pekora#recent"]:visible');
    const name = page.getByRole('heading', { level: 1, name: 'Usada Pekora', exact: true });
    await recent.click();
    await expect(name).toBeVisible();
    await expect(page.locator('section#recent')).toBeAttached();
    await page.goBack();
    // The talent page is still in the document now, hidden.
    await recent.click();
    await expect(name).toBeVisible();
    await expect(page.locator('section#recent')).toBeInViewport();
    await scrollEnds(page);

    const place = await page.evaluate(() => {
      window.scrollTo(0, 200);
      return window.scrollY;
    });
    await page.goBack();
    await expect(recent).toBeVisible();
    await page.goForward();
    await expect(name).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(place);
  });

  /** Leaves the talent page by the nav, or the footer for Tags (#636). Next keeps three pages, so it then drops that one. */
  const visitOthers = async (page: Page) => {
    const others = ['music', 'lives', 'tags'];
    for (const path of others) {
      await page
        .locator(`:is(header, footer) a[href="/en/${path}"]:visible`)
        .first()
        .evaluate((link: HTMLElement) => link.click());
      await expect(page).toHaveURL(new RegExp(`/en/${path}$`));
      await expect(page.locator('h1:visible')).toBeVisible();
    }
    await expect(page.locator('section#recent')).toHaveCount(0);
    return others.length;
  };

  /** By a link to a section's address, then to the top, away, and back when Next has dropped it. */
  const backToTheTop = async (page: Page, atOnce = false) => {
    await page.goto('/en/talents/pekora/music');
    await page.locator('a[href="/en/talents/pekora#recent"]:visible').click();
    const section = page.locator('section#recent');
    await expect(section).toBeInViewport();
    await scrollEnds(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const steps = await visitOthers(page);
    if (atOnce) await page.evaluate((n) => window.history.go(-n), steps);
    else for (let i = 0; i < steps; i++) await page.goBack();
    await expect(page).toHaveURL(/#recent$/);
    await expect(section).toBeVisible();
    // Long enough for the page to have gone to the section, if it was going to.
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  };

  /** As `<Link>` does: the pages in the nav have no link to a talent's section. */
  const followToRecent = (page: Page) =>
    page.evaluate(() =>
      (
        window as unknown as { next: { router: { push: (href: string) => void } } }
      ).next.router.push('/en/talents/pekora#recent'),
    );

  // At once is what choosing a page from the browser's Back menu does.
  for (const atOnce of [false, true]) {
    test(`back to a section’s address keeps the reader at the top, after Next has dropped the page${atOnce ? ', several pages at once' : ''} (#596)`, async ({
      page,
    }) => {
      await backToTheTop(page, atOnce);
    });
  }

  test('a link to the same section still goes there after that, on a page Next kept (#596)', async ({
    page,
  }) => {
    await backToTheTop(page);
    // Forward again, which leaves the talent page hidden but kept.
    await page.goForward();
    await expect(page).toHaveURL(/\/en\/music$/);
    await expect(page.locator('h1:visible')).toBeVisible();
    await followToRecent(page);
    await expect(page).toHaveURL(/#recent/);
    await expect(page.locator('section#recent')).toBeInViewport();
    await scrollEnds(page);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });

  test('a link to the same section still goes there after that, on a page Next dropped (#596)', async ({
    page,
  }) => {
    await backToTheTop(page);
    await visitOthers(page);
    await followToRecent(page);
    await expect(page.locator('section#recent')).toBeInViewport();
    await scrollEnds(page);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });

  test('a jump inside the page is at once with reduced motion (#548)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/en/talents/pekora');
    await expect(page.locator('#moments-heading')).toBeVisible();
    await tocHydrated(page);
    await recordScroll(page);
    await page.getByTestId('talent-toc').getByRole('link', { name: 'Big moments' }).click();
    await scrollEnds(page);
    expect(new Set(await recorded(page)).size).toBe(1);
  });

  test('a shared link to a section opens at that section, under the table of contents (#398)', async ({
    page,
  }) => {
    // The sections stream in after the browser has looked for the id, so without help
    // it stays at the top of the page.
    await page.goto('/en/talents/pekora#moments');
    const toc = page.getByTestId('talent-toc');
    const heading = page.locator('#moments-heading');
    await expect(heading).toBeVisible();
    // The gap between the bottom of the table of contents and the section's heading.
    const gap = async () => {
      const tocBox = await toc.boundingBox();
      const headingBox = await heading.boundingBox();
      return tocBox && headingBox ? headingBox.y - (tocBox.y + tocBox.height) : Number.NaN;
    };
    // Wait until it has scrolled and come to rest: the same place two readings apart.
    await expect
      .poll(async () => {
        const before = await page.evaluate(() => window.scrollY);
        await page.waitForTimeout(250);
        const after = await page.evaluate(() => window.scrollY);
        return before > 0 && before === after;
      })
      .toBe(true);
    // Then one reading, checked both ways.
    const settled = await gap();
    expect(settled).toBeGreaterThanOrEqual(0);
    expect(settled).toBeLessThan(40);
  });

  // Five most-viewed videos show; with more, 「10位まで見る」 opens rows 6 to 10 (#432).
  // The CI seed may have five or fewer, so both cases are checked.
  test('the most-viewed list opens up to the top 10 when there are more than five', async ({
    page,
  }) => {
    await page.goto('/en/talents/pekora');
    const views = page.locator('section#views');
    await expect(views.getByRole('heading', { level: 2, name: 'Views' })).toBeVisible();
    const more = views.getByTestId('talent-top-videos-more');
    if ((await more.count()) > 0) {
      const summary = more.locator('summary');
      await expect(summary).toHaveText('Show the top 10');
      await summary.click();
      await expect(more.getByRole('listitem').first()).toBeVisible();
    } else {
      const shown = views.getByTestId('talent-top-videos').getByRole('listitem');
      expect(await shown.count()).toBeLessThanOrEqual(5);
    }
  });

  test('a talent with no videos gets the empty state, not zeros', async ({ page }) => {
    await page.goto('/ja/talents/hyakuto-kyoko');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('百灯キョーコ');
    await expect(page.getByRole('heading', { name: '動画はまだ集計していません' })).toBeVisible();
    await expect(page.getByTestId('talent-toc')).toHaveCount(0);
    await expect(page.getByTestId('talent-summary')).toHaveCount(0);
    await expect(page.getByTestId('talent-celebration')).toContainText('次のお祝い');
    // The others in her unit.
    await expect(page.getByTestId('talent-mate-suzuna-tsuzuri')).toBeVisible();
    await expect(page.getByTestId('talent-mate-hyakuto-kyoko')).toHaveCount(0);
  });

  test('the affiliation is 「hololive JP の3期生」 in Japanese and "hololive JP’s Gen 3" in English (#399, #431, #445)', async ({
    page,
  }) => {
    await page.goto('/ja/talents/pekora');
    const hero = page.getByTestId('talent-hero');
    // The branch and the unit are in the sentence under the name (#445).
    await expect(page.getByTestId('talent-branch-link')).toHaveText('hololive JP');
    await expect(page.getByTestId('talent-unit-link')).toHaveText('3期生');
    await expect(page.getByTestId('talent-intro')).toContainText('hololive JP の3期生のタレント');
    // The hero and the collaborators: video titles may say anything.
    await expect(hero).not.toContainText(/\bGen \d|Gamers/);
    await expect(page.locator('section#collab')).not.toContainText(/\bGen \d|Gamers/);

    await page.goto('/en/talents/pekora');
    await expect(page.getByTestId('talent-unit-link')).toHaveText('Gen 3');
    await expect(page.getByTestId('talent-intro')).toContainText('a member of hololive JP’s Gen 3');
  });
});
