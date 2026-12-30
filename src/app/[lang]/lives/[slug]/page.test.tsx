// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { LIVES } from '@/data/lives';
import type { MissingSetlist } from '@/domain/live/live';

import ja from '@/i18n/dictionaries/ja.json';

import NotFound from '../../not-found';
import LivePage, { generateMetadata, generateStaticParams } from './page';

// No live is recorded as checked yet, so the tests record one.
const CHECKED = vi.hoisted(() => 'everyday-of-light');
vi.mock('@/data/live-setlists', async (original) => {
  const { LIVE_SETLISTS } = await original<typeof import('@/data/live-setlists')>();
  const checked: MissingSetlist = {
    status: 'none',
    checkedOn: '2026-12-20',
    sources: [{ kind: 'press', url: 'https://checked.example/live' }],
  };
  return { LIVE_SETLISTS: { ...LIVE_SETLISTS, [CHECKED]: checked } };
});
vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ connection: async () => {} }));
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
const getTalents = vi.hoisted(() => vi.fn());
beforeEach(() => {
  getTalents.mockResolvedValue(TALENTS);
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-27T03:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});
vi.mock('@/db/queries', () => ({
  getTalents,
  getMusicCatalog: async () => ({
    videos: [
      {
        id: 'video1',
        title: 'Stellar Stellar',
        hostId: 'hoshimachi-suisei',
        participantIds: ['hoshimachi-suisei'],
        tags: ['original', 'Stellar Stellar'],
      },
      {
        id: 'video2',
        title: 'TwiLight',
        hostId: 'irys',
        participantIds: ['irys'],
        tags: ['original', 'TwiLight'],
      },
      {
        id: 'video3',
        title: 'ERROR',
        hostId: 'azki',
        participantIds: ['azki'],
        tags: ['original', 'ERROR'],
      },
      {
        id: 'video4',
        title: 'BERSERKER',
        hostId: 'irys',
        participantIds: ['irys'],
        tags: ['original', 'BERSERKER'],
      },
      {
        id: 'video8',
        title: '初恋',
        hostId: 'kobo-kanaeru',
        participantIds: ['kobo-kanaeru'],
        tags: ['original', '初恋'],
      },
      {
        id: 'video5',
        title: 'コトノハ',
        hostId: 'azki',
        participantIds: ['azki'],
        tags: ['original', 'コトノハ'],
      },
      {
        id: 'video6',
        title: 'オレンジ',
        hostId: 'juufuutei-raden',
        participantIds: ['juufuutei-raden'],
        tags: ['cover', 'オレンジ'],
      },
      {
        id: 'video7',
        title: 'フェリシア',
        hostId: 'azki',
        participantIds: ['azki'],
        tags: ['original', 'フェリシア'],
      },
    ],
    statsAsOf: null,
  }),
}));

const pageFor = (slug: string, searchParams: Record<string, string> = {}, lang = 'ja') =>
  LivePage({
    params: Promise.resolve({ lang, slug }),
    searchParams: Promise.resolve(searchParams),
  });

/** The page's HTML, without React's comments between pieces of text. */
async function htmlFor(...args: Parameters<typeof pageFor>) {
  const stream = await renderToReadableStream(await pageFor(...args));
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
}

it('is not found before anything streams, for a slug it does not have', async () => {
  // A real 404 takes both: see `missing/page.tsx`.
  expect(await pageFor('no-such-live')).toEqual(<NotFound />);
  await expect(
    generateMetadata({
      params: Promise.resolve({ lang: 'ja', slug: 'no-such-live' }),
      searchParams: Promise.resolve({}),
    }),
  ).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  for (const { slug } of generateStaticParams())
    await expect(pageFor(slug)).resolves.not.toEqual(<NotFound />);
});

it.each(['ja', 'en'])('renders every live in %s', async (lang) => {
  for (const { slug } of LIVES) {
    const html = await htmlFor(slug, {}, lang);
    expect(html).toContain('data-testid="live-setlist"');
    expect(html).toContain('data-testid="live-sources"');
    expect(html).not.toContain('undefined');
  }
});

it.each([
  // The day before, the first and last minute, and the day after, in Japan.
  ['music-stage-2027', '2027-01-08T14:59:00Z', false],
  ['music-stage-2027', '2027-01-08T15:00:00Z', true],
  ['music-stage-2027', '2027-01-10T14:59:00Z', true],
  ['music-stage-2027', '2027-01-10T15:00:00Z', false],
  // A tour: on a day with a show, and between two of them.
  ['once-upon-a-stellar', '2026-09-08T03:00:00Z', true],
  ['once-upon-a-stellar', '2026-10-15T03:00:00Z', false],
])('says beside the date whether %s has a show at %s: %s (#660)', async (slug, now, isOn) => {
  vi.setSystemTime(new Date(now));
  const html = await htmlFor(slug);
  expect(html.includes('>本日開催<')).toBe(isOn);
});

it('says the setlist comes after a live that is not over', async () => {
  const at = (now: string) => {
    vi.setSystemTime(new Date(now));
    return htmlFor('8th-fes');
  };
  expect(await at('2027-03-11T14:59:00Z')).toContain(
    'このライブは開催前です。公演終了後に掲載します。',
  );
  const during = await at('2027-03-11T15:00:00Z');
  expect(during).toContain('公演終了後に掲載します。');
  expect(during).not.toContain('開催前です。');
  expect(await at('2027-03-14T15:00:00Z')).toContain('セットリストはまだ確認できていません。');
  // Time alone never makes it "couldn't confirm".
  expect(await at('2029-03-14T15:00:00Z')).toContain('セットリストはまだ確認できていません。');
});

it('says the setlist could not be confirmed only when someone looked', async () => {
  const html = await htmlFor(CHECKED);
  expect(html).toContain(ja.lives.detail.setlist.unknown);
  expect(html).not.toContain(ja.lives.detail.setlist.unchecked);
  // Nothing on the page came from where nobody found anything.
  expect(html).not.toContain('checked.example');
});

it('shows where a live went, when it had more than one city', async () => {
  const html = await htmlFor('once-upon-a-stellar', {}, 'en');
  expect(html).toContain('4 cities');
  // Two days in Yokohama, and one in each of the others.
  expect(html).toContain('5 shows');
  expect(html).toContain('09.08–09');
  expect(html).toContain('Tue–Wed');
  // An afternoon and an evening show in Yokohama, then two days in Tokyo.
  expect(await htmlFor('kowairo-entropy')).toContain('4公演');
  const withGuests = await htmlFor('world-tour-25');
  expect(withGuests).toContain('ICC Sydney・SMASH!');
  // The guests are in the schedule, so the header doesn't list them again.
  const header = withGuests.slice(0, withGuests.indexOf('data-testid="live-schedule"'));
  expect(header).not.toContain('/ja/talents/ouro-kronii');
  expect(withGuests).toContain('/ja/talents/ouro-kronii');
  expect(await htmlFor('6th-fes')).not.toContain('data-testid="live-schedule"');
});

it('leaves only the songs someone sang, and links a song that has a page', async () => {
  const html = await htmlFor('6th-fes', { talent: 'hoshimachi-suisei', show: '1' });
  // Stellar Stellar, PLATONIC GIRL, and the two everyone in STAGE1 sang.
  expect(html).toMatch(/星街すいせい<\/a>が歌った曲 <span[^>]*><span[^>]*>4<\/span>曲/);
  expect(html).toContain('（うち全員の曲 2曲）');
  expect(html).toContain('href="/ja/music/songs/stellar-stellar"');
  expect(html).not.toContain('data-testid="live-show-2"');
});

it('does not say a guest who sang alone at a solo live was with the artist', async () => {
  const html = await htmlFor('new-underworld-order', {}, 'en');
  const rowOf = (title: string) => {
    const start = html.indexOf(title);
    expect(start).toBeGreaterThan(-1);
    return html.slice(start, html.indexOf('</li>', start)).replace(/<[^>]*>/g, ' ');
  };
  expect(rowOf('Reaper vs. Sheep')).toContain('Watame');
  expect(rowOf('Reaper vs. Sheep')).not.toContain('with');
  expect(rowOf('曇天羊')).toMatch(/with\s+(Tsunomaki )?Watame/);
});

it('opens the same stop from an old numbered link and from its name (#596)', async () => {
  const open = (show: string) => htmlFor('world-tour-25', { show }, 'en');
  const [byNumber, byName] = await Promise.all([open('4'), open('seoul')]);
  for (const html of [byNumber, byName]) {
    expect(html).toMatch(/<a[^>]*aria-current="[^"]*"[^>]*>(<[^>]*>)*Seoul/);
    expect(html).toContain('/en/lives/world-tour-25?show=hong-kong');
  }
});

it.each([
  ['初恋', 'ahoy-youre-all-pirates'],
  ['コトノハ', 'stand-at-the-crossroads'],
  ['コトノハ', '3rd-fes'],
  ['オレンジ', 'representing-entas'],
])('shows %s without a link in %s: its page has another song too (#596)', async (title, slug) => {
  const html = await htmlFor(slug);
  expect(html).toContain(title);
  expect(html).not.toContain(`/music/songs/${encodeURIComponent(title)}`);
});

it('links a song in the same setlist that has a page of its own', async () => {
  const html = await htmlFor('representing-entas');
  expect(html).toContain(`/music/songs/${encodeURIComponent('フェリシア')}`);
});

it('links neither of the two songs that share one page', async () => {
  const [irys, towa] = await Promise.all([
    htmlFor('hope-beyond-the-stars'),
    htmlFor('break-your-xxx'),
  ]);
  expect(irys).toContain('TwiLight');
  expect(towa).toContain('Twilight');
  expect(irys + towa).not.toContain('/music/songs/twilight');
  const shinier = await htmlFor('shinier');
  expect(shinier).toContain('-ERROR');
  expect(shinier).not.toContain('/music/songs/error');
});

it('does not count what it cannot confirm, or say a guest was in a song by everyone', async () => {
  const partial = await htmlFor('world-tour-24', { talent: 'kobo-kanaeru', show: '2' }, 'en');
  expect(partial).toMatch(
    /Kobo Kanaeru<\/a>: <span[^>]*><span[^>]*>0<\/span> songs<\/span> confirmed/,
  );
  expect(partial).not.toContain(' sang ');
  const withGuest = await htmlFor('connect-the-world', {}, 'en');
  expect(withGuest).toContain('All performers except guests');
  expect(withGuest).not.toContain('>Everyone<');
});

it('does not narrow to someone the database does not have', async () => {
  getTalents.mockResolvedValue(TALENTS.filter(({ id }) => id !== 'mori-calliope'));
  const html = await htmlFor('connect-the-world', { talent: 'mori-calliope' });
  expect(html).not.toContain('data-testid="live-setlist-chosen"');
  expect(html).toContain('PSYCHO');
  expect(html).toContain('森カリオペ');
  expect(html).not.toContain('/talents/mori-calliope');
});

it('has its own title, date and canonical', async () => {
  const metadata = await generateMetadata({
    params: Promise.resolve({ lang: 'en', slug: '6th-fes' }),
    searchParams: Promise.resolve({ talent: 'watame' }),
  });
  expect(metadata.title).toBe('hololive 6th fes. Color Rise Harmony');
  expect(metadata.description).toContain('March 8');
  expect(metadata.alternates?.canonical).toMatch(/\/en\/lives\/6th-fes$/);
});

it('links each song a medley names, and not the ones without a page (#505)', async () => {
  // None of these is in the catalog.
  const none = await htmlFor('spectra-of-nova');
  expect(none).toContain('メドレー（NEXT COLOR PLANET、Starry Jet）');
  const html = await htmlFor('hope-beyond-the-stars');
  expect(html).toMatch(
    /IRyS ROCKメドレー（HERE COMES HOPE、<a [^>]*href="\/ja\/music\/songs\/berserker"[^>]*>BERSERKER<\/a>、LIVING DEAD）/,
  );
});
