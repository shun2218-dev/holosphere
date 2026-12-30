// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { LIVES } from '@/data/lives';

import LivesPage, { generateMetadata } from './page';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const getTalents = vi.hoisted(() => vi.fn());
vi.mock('@/db/queries', () => ({ getTalents }));

beforeEach(() => {
  getTalents.mockResolvedValue(TALENTS);
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-27T03:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

/** The page's HTML, without React's comments between pieces of text. */
async function htmlFor(searchParams: Record<string, string> = {}, lang = 'ja') {
  const stream = await renderToReadableStream(
    await LivesPage({
      params: Promise.resolve({ lang }),
      searchParams: Promise.resolve(searchParams),
    }),
  );
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
}

const slugsIn = (html: string) =>
  [...html.matchAll(/data-testid="live-([a-z0-9-]+)"/g)]
    .map(([, slug]) => slug)
    .filter((slug) => LIVES.some((live) => live.slug === slug));

it('lists what is still to come, soonest first, then the past, newest first', async () => {
  const slugs = slugsIn(await htmlFor());
  expect(slugs).toHaveLength(LIVES.length);
  expect(slugs.slice(0, 8)).toEqual([
    'music-stage-2027',
    'project-allegro',
    'hyakka-ryoran-ayafubumi',
    'promesse-de-neige',
    '8th-fes',
    'mr-jukebox-episode-wan',
    'sora-10th-anniversary-party',
    'dream-spark',
  ]);
  expect(slugs.at(-1)).toBe('the-shitest-start');
});

it('moves a live to the past the day after its last day, in Japan', async () => {
  const firstAt = async (now: string) => {
    vi.setSystemTime(new Date(now));
    return slugsIn(await htmlFor())[0];
  };
  // 23:59 on the last day of MUSIC STAGE, then midnight.
  expect(await firstAt('2027-01-10T14:59:00Z')).toBe('music-stage-2027');
  expect(await firstAt('2027-01-10T15:00:00Z')).toBe('project-allegro');
  vi.setSystemTime(new Date('2100-01-01T00:00:00Z'));
  expect(await htmlFor()).not.toContain('id="lives-upcoming"');
});

it('marks the lives with a show today, in Japan, and only those (#660)', async () => {
  const titleOf = (row: string) => row.match(/<h3[^>]*><a[^>]*>([^<]*)/)?.[1];
  const markedAt = async (now: string, lang = 'ja') => {
    vi.setSystemTime(new Date(now));
    const rows = (await htmlFor({}, lang)).split('<article').slice(1);
    return rows.filter((row) => row.includes('data-testid="today-mark"')).map(titleOf);
  };
  expect(await markedAt('2027-01-08T14:59:00Z')).toEqual([]);
  expect(await markedAt('2027-01-08T15:00:00Z')).toEqual(['hololive RECORDS MUSIC STAGE 2027']);
  expect(await markedAt('2027-01-10T14:59:00Z', 'en')).toEqual([
    'hololive RECORDS MUSIC STAGE 2027',
  ]);
  expect(await markedAt('2027-01-10T15:00:00Z')).toEqual([]);
});

it('shows one person’s solo lives, with their name in the field', async () => {
  const html = await htmlFor({ talent: 'watame', kind: 'solo' });
  // Two of their own, and one they were a guest at.
  expect(slugsIn(html)).toEqual([
    'watame-night-fever-tokyo-garden-theater',
    'new-underworld-order',
    'watame-night-fever-zepp-tokyo',
  ]);
  expect(html).toContain('出演者：角巻わため');
});

it('says so when nothing matches, and offers the whole list', async () => {
  const html = await htmlFor({ talent: 'himemori-luna', kind: 'solo' });
  expect(slugsIn(html)).toEqual([]);
  expect(html).toContain('data-testid="lives-empty"');
  expect(html).not.toContain('"ItemList"');
});

it('describes only the lives it shows to search engines', async () => {
  expect(await htmlFor()).toContain(`"numberOfItems":${LIVES.length}`);
  expect(await htmlFor({ talent: 'watame', kind: 'solo' })).toContain('"numberOfItems":3');
});

it('names someone the database does not have, without a face or a filter for them', async () => {
  getTalents.mockResolvedValue(TALENTS.filter(({ id }) => id !== 'watame'));
  const html = await htmlFor({ talent: 'watame' });
  expect(slugsIn(html)).toHaveLength(LIVES.length);
  expect(html).toContain('角巻わため');
  expect(html).not.toContain('data-testid="live-performer-selected"');
});

it('ignores a talent it does not have, and reads a search sent before hydration', async () => {
  expect(slugsIn(await htmlFor({ talent: 'nobody' }))).toHaveLength(LIVES.length);
  expect(await htmlFor({ q: 'わため' })).toContain('data-testid="live-performer-watame"');
});

it('shows the year of the next live as a calendar, and only its lives', async () => {
  const html = await htmlFor({ view: 'calendar' });
  expect(slugsIn(html)).toEqual([
    'music-stage-2027',
    'project-allegro',
    'hyakka-ryoran-ayafubumi',
    'promesse-de-neige',
    '8th-fes',
    'mr-jukebox-episode-wan',
    'sora-10th-anniversary-party',
  ]);
  expect(html).toContain('"numberOfItems":7');
  expect(html).toContain('href="/ja/lives?view=calendar&amp;year=2026"');
  expect(html).not.toContain('data-testid="live-calendar-next"');
  // Only MUSIC STAGE and the fes. are in the site's colour. A solo live with three guests isn't.
  expect(html.match(/background:var\(--hs-accent\)[^>]*>\d+</g)).toHaveLength(5);
});

it('puts a tour on the days of its shows, in each month it has one', async () => {
  const html = await htmlFor({ view: 'calendar', year: '2025', kind: 'tour' });
  expect(slugsIn(html).filter((slug) => slug === 'world-tour-25')).toHaveLength(3);
  expect(html).toContain('12, 27');
  expect(html).toContain('2025年7月12日、2025年7月27日');
  // Two tours, though one is in three months of it.
  expect(html).toContain('"numberOfItems":2');
});

it('splits a day two artists share, and says which months are over', async () => {
  // 7 November 2026: ときのそら, and 星街すいせい in Nagoya. No other day in 2026 is shared.
  const html = await htmlFor({ view: 'calendar', year: '2026' });
  expect(html.match(/background:linear-gradient[^>]*>\d+</g)).toEqual([
    expect.stringMatching(/>7<$/),
  ]);
  // One fes. in March: ten months are over, and December, the month it is, isn't.
  const fes = await htmlFor({ view: 'calendar', year: '2026', kind: 'fes' });
  expect(fes.match(/公演なし/g)).toHaveLength(10);
  expect(fes.match(/予定なし/g)).toHaveLength(1);
});

it('shows a guest of one city only on the day they were there', async () => {
  const html = await htmlFor({
    view: 'calendar',
    talent: 'ouro-kronii',
    kind: 'tour',
    year: '2025',
  });
  expect(slugsIn(html).filter((slug) => slug === 'world-tour-25')).toHaveLength(1);
});

it('lists a tour on the days and in the cities the chosen talent was at (#606)', async () => {
  const rowIn = async (search: Record<string, string>, lang?: string) => {
    const html = await htmlFor({ kind: 'tour', ...search }, lang);
    return html.split('data-testid="live-world-tour-25"')[1].split('</article>')[0];
  };
  const kronii = await rowIn({ talent: 'ouro-kronii' });
  expect(kronii).toContain('dateTime="2025-07-12"');
  expect(kronii).toContain('>07.12</time>');
  expect(kronii).toContain('>シドニー</p>');
  expect(await rowIn({ talent: 'ouro-kronii' }, 'en')).toContain('>Sydney</p>');
  // Nobody chosen: the whole tour.
  expect(await rowIn({})).toContain('>07.12–2026.02.27</time>');
});

it('keeps the calendar when the filters change it, or leave nothing', async () => {
  const html = await htmlFor({ view: 'calendar', year: '2024', talent: 'watame' });
  expect(html).toContain(
    'href="/ja/lives?kind=fes&amp;talent=watame&amp;view=calendar&amp;year=2024"',
  );
  const empty = await htmlFor({ view: 'calendar', talent: 'himemori-luna', kind: 'solo' });
  expect(empty).toContain('data-testid="lives-empty"');
  expect(empty).toContain('href="/ja/lives?view=calendar"');
});

it('has one canonical for every filter', async () => {
  const metadata = await generateMetadata({
    params: Promise.resolve({ lang: 'en' }),
    searchParams: Promise.resolve({ kind: 'solo' }),
  });
  expect(metadata.alternates?.canonical).toMatch(/\/en\/lives$/);
});
