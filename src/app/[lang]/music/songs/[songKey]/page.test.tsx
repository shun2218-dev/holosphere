// @vitest-environment node
import type { ReactElement } from 'react';
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { MusicVideo } from '@/domain/video/music';

import NotFound from '../../../not-found';
import SongHubPage, { generateMetadata, generateStaticParams } from './page';

vi.mock('server-only', () => ({}));
// Outside Next there is no cache to configure.
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }));

const video: MusicVideo = {
  id: 'v1',
  title: 'フォニイ / cover',
  hostId: 'pekora',
  participantIds: ['pekora'],
  startedAt: '2024-01-01T00:00:00Z',
  durationMin: 4,
  kind: 'solo',
  tags: ['cover', 'フォニイ'],
  viewCount: 1000,
  likeCount: null,
  commentCount: null,
};

const catalog = vi.hoisted(() => ({ empty: false, more: [] as MusicVideo[] }));

vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getMusicCatalog: async () => ({
    videos: catalog.empty ? [] : [video, ...catalog.more],
    statsAsOf: null,
  }),
}));

afterEach(() => {
  catalog.more = [];
});

/** The whole page's HTML in `lang`, without React's comments between pieces of text. */
const htmlFor = async (lang: string, songKey: string, search: Record<string, string> = {}) => {
  const page = await SongHubPage({
    params: Promise.resolve({ lang, songKey }),
    searchParams: Promise.resolve(search),
  });
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
};

/** The sentence under the title (#445), as text. */
const summaryOf = (html: string) =>
  /data-testid="song-hub-summary"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1].replace(/<[^>]+>/g, '');

/** A card's date and views, as the list shows them. */
const cardOf = (html: string, id: string) => {
  const match = new RegExp(
    `<span class="block">([^<]+)</span><span[^>]*data-testid="song-video-views-${id}"[^>]*>[\\s\\S]*?<span class="sr-only">[^<]*</span>([^<]+)</span>`,
  ).exec(html);
  return { date: match?.[1], views: match?.[2] };
};

const pageFor = (songKey: string) =>
  SongHubPage({
    params: Promise.resolve({ lang: 'en', songKey }),
    searchParams: Promise.resolve({}),
  });

// The page itself is the not-found view, not a part of it under `<Suspense>`, and the
// metadata calls `notFound()`: together they make a real 404 (#284, `missing/page.tsx`).
it.each([
  'definitely-not-a-real-song-xyz',
  // A category tag, which never makes a hub.
  'cover',
  // Normalizes to nothing.
  '---',
])('/en/music/songs/%s is not found before anything streams', async (songKey) => {
  expect(await pageFor(songKey)).toEqual(<NotFound />);
  await expect(
    generateMetadata({
      params: Promise.resolve({ lang: 'en', songKey }),
      searchParams: Promise.resolve({}),
    }),
  ).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
});

it('lets a song in the catalog through', async () => {
  await expect(pageFor(encodeURIComponent('フォニイ'))).resolves.not.toEqual(<NotFound />);
});

it('prerenders only a placeholder that is never a song', async () => {
  const params = generateStaticParams();
  expect(params).toHaveLength(1);
  expect(await pageFor(params[0].songKey)).toEqual(<NotFound />);
});

// The streamed part draws the hub the page found, and never looks it up again: a
// second lookup could miss the song if the catalog changed in between, and a
// `notFound()` under `<Suspense>` is a 404 page with a 200 status (#454).
it('draws the hub it checked, even if the catalog loses the song meanwhile', async () => {
  const page = (await pageFor(encodeURIComponent('フォニイ'))) as ReactElement<{
    children: ReactElement<Record<string, unknown>>;
  }>;
  const content = page.props.children;
  catalog.empty = true;
  try {
    const render = content.type as (props: Record<string, unknown>) => Promise<unknown>;
    await expect(render(content.props)).resolves.toBeTruthy();
  } finally {
    catalog.empty = false;
  }
});

it('says what the song has, with the numbers of its buttons and cards (#445)', async () => {
  catalog.more = [
    {
      ...video,
      id: 'v2',
      hostId: 'miko',
      participantIds: ['miko', 'hoshimachi-suisei'],
      startedAt: '2024-05-01T00:00:00Z',
      viewCount: 2_500_000,
    },
    { ...video, id: 'v3', hostId: 'pekora', startedAt: '2025-02-01T00:00:00Z', viewCount: 10 },
  ];
  const html = await htmlFor('ja', encodeURIComponent('フォニイ'));
  const first = cardOf(html, 'v1');
  const top = cardOf(html, 'v2');
  expect(first.date).toBe('2024年1月1日');
  expect(top.views).toBe('250万');
  // The kind's button.
  expect(html).toContain('>歌ってみた 3<');
  expect(summaryOf(html)).toBe(
    `フォニイには、ホロライブの3人による動画が3本あり、すべて歌ってみたです。最初に投稿したのは兎田ぺこら（${first.date}）で、いちばん見られているのはさくらみこの動画（${top.views}回）です。`,
  );
});

it('names both talents of the shared channel in the summary, joined with 「と」 (#532)', async () => {
  const joint = {
    ...video,
    hostId: 'fuwawa-abyssgard',
    participantIds: ['fuwawa-abyssgard', 'mococo-abyssgard'],
  };
  catalog.more = [
    { ...joint, id: 'v2', startedAt: '2023-01-01T00:00:00Z', viewCount: 5 },
    { ...joint, id: 'v3', startedAt: '2025-01-01T00:00:00Z', viewCount: 5000 },
  ];
  const key = encodeURIComponent('フォニイ');
  expect(summaryOf(await htmlFor('ja', key))).toContain(
    '最初に投稿したのはフワワ・アビスガードとモココ・アビスガード（2023年1月1日）で、いちばん見られているのはフワワ・アビスガードとモココ・アビスガードの動画',
  );
  expect(summaryOf(await htmlFor('en', key))).toContain('Fuwawa Abyssgard and Mococo Abyssgard');
});

it('says when the first video is also the most viewed, and what most of them are (#445)', async () => {
  catalog.more = [
    { ...video, id: 'v2', tags: ['dance', 'フォニイ'], viewCount: 10 },
    { ...video, id: 'v3', tags: ['cover', 'フォニイ'], viewCount: 20 },
    { ...video, id: 'v4', tags: ['dance', 'フォニイ'], viewCount: 5 },
  ].map((entry, index) => ({ ...entry, startedAt: `2025-0${index + 1}-01T00:00:00Z` }));
  const summary = summaryOf(await htmlFor('en', encodeURIComponent('フォニイ')));
  // 2 of 4 are covers and 2 dance covers: the tie goes to the button order (covers).
  expect(summary).toBe(
    'フォニイ has 4 videos by 1 hololive talent, and 2 of them are covers. The first was posted by Usada Pekora (Jan 1, 2024), and it is also the most viewed (1,000 views).',
  );
});

it('names no most-viewed video while any count is unknown (it could be the largest)', async () => {
  catalog.more = [
    { ...video, id: 'v2', tags: ['cover', 'フォニイ'], viewCount: 10 },
    { ...video, id: 'v3', tags: ['cover', 'フォニイ'], viewCount: null },
  ].map((entry, index) => ({ ...entry, startedAt: `2025-0${index + 1}-01T00:00:00Z` }));
  const summary = summaryOf(await htmlFor('en', encodeURIComponent('フォニイ')));
  expect(summary).toMatch(/The first was posted by Usada Pekora \(Jan 1, 2024\)\.$/);
  expect(summary).not.toContain('most viewed');
});

/** The videos that the picture, the backdrop and the button are about, and the button's words. */
const heroOf = (html: string) => {
  const button = /<a href="[^"]*v=([\w-]+)"[^>]*data-testid="song-watch"[^>]*>([^<]*)</.exec(html);
  return {
    picture: /data-testid="song-hero-art"[^>]*><span data-testid="video-art-([^"]*)"/.exec(
      html,
    )?.[1],
    backdrop: /data-testid="backdrop"[\s\S]*?\/vi\/([^/]+)\//.exec(html)?.[1],
    button: button?.[1],
    label: button?.[2],
  };
};
const allOf = (id: string, label: string) => ({ picture: id, backdrop: id, button: id, label });

it('is about one video, whatever the list shows (#616)', async () => {
  // A cover, then a Short of the original, then its music video.
  catalog.more = [
    { ...video, id: 'v2', tags: ['original', 'フォニイ'], durationMin: 1, hostId: 'miko' },
    {
      ...video,
      id: 'v3',
      tags: ['original', 'フォニイ'],
      title: 'MV',
      hostId: 'miko',
      viewCount: 9,
    },
  ].map((entry, index) => ({ ...entry, startedAt: `2025-0${index + 1}-01T00:00:00Z` }));
  const key = encodeURIComponent('フォニイ');
  const searches: Record<string, string>[] = [
    {},
    { kind: 'cover' },
    { sort: 'views' },
    { shorts: 'only' },
  ];
  for (const search of searches) {
    const html = await htmlFor('ja', key, search);
    expect(heroOf(html)).toEqual(allOf('v3', 'オリジナル曲を見る'));
    expect(summaryOf(html)).toContain(
      'さくらみこが2025年2月1日にオリジナル曲の動画を投稿していて、いちばん見られているのは兎田ぺこらの動画（1,000回）です。',
    );
  }
  expect(heroOf(await htmlFor('en', key))).toEqual(allOf('v3', 'Watch the original'));
});

it('names whose cover it is after their Short, both owners of the shared channel too (#616)', async () => {
  const joint = {
    ...video,
    hostId: 'fuwawa-abyssgard',
    participantIds: ['fuwawa-abyssgard', 'mococo-abyssgard'],
    startedAt: '2023-01-01T00:00:00Z',
  };
  catalog.more = [
    { ...joint, id: 'v2', durationMin: 1 },
    { ...joint, id: 'v3', startedAt: '2025-01-01T00:00:00Z', viewCount: 5000 },
  ];
  const key = encodeURIComponent('フォニイ');
  const html = await htmlFor('ja', key);
  expect(heroOf(html)).toEqual(
    allOf('v3', 'フワワ・アビスガードとモココ・アビスガードの動画を見る'),
  );
  expect(summaryOf(html)).toContain(
    'フワワ・アビスガードとモココ・アビスガードが2025年1月1日に投稿した歌ってみたの動画が、いちばん見られています（5,000回）。',
  );
  const english = await htmlFor('en', key);
  expect(heroOf(english).label).toBe('Watch Fuwawa Abyssgard and Mococo Abyssgard’s video');
  expect(summaryOf(english)).toContain(
    'The most viewed is a cover posted by Fuwawa Abyssgard and Mococo Abyssgard on Jan 1, 2025 (5,000 views).',
  );
});

it('calls the first video the first (#616)', async () => {
  const html = await htmlFor('ja', encodeURIComponent('フォニイ'));
  expect(heroOf(html)).toEqual(allOf('v1', '最初の動画を見る'));
});

it('says a song with one video in its own words, without its views (#445)', async () => {
  const html = await htmlFor('ja', encodeURIComponent('フォニイ'));
  expect(summaryOf(html)).toBe(
    'HoloSphere にあるフォニイの動画は、まだ兎田ぺこらが2024年1月1日に公開した歌ってみたの1本だけです。',
  );
});

// A `%` in the song's name (#352): the page answers the `~25` address its links use,
// and its canonical, hreflang and share card agree with them.
it('opens a song with a % in its name at the address its links use', async () => {
  catalog.more = [{ ...video, id: 'v2', title: '100% Love / cover', tags: ['cover', '100% Love'] }];
  const html = await htmlFor('ja', '100~25-love');
  expect(html).toContain('data-testid="song-hub-title"');
  expect(html).toContain('100% Love</h1>');
  expect(html).toContain('/ja/music/songs/100~25-love');
  expect(html).not.toContain('100%25-love');

  const metadata = await generateMetadata({
    params: Promise.resolve({ lang: 'ja', songKey: '100~25-love' }),
    searchParams: Promise.resolve({}),
  });
  expect(metadata.alternates?.canonical).toBe('/ja/music/songs/100~25-love');
  expect(metadata.alternates?.languages).toMatchObject({ en: '/en/music/songs/100~25-love' });
  expect(JSON.stringify(metadata.openGraph)).toContain('title=100%25+Love');
});

/** A song's lives, as text by slug. */
const livesOf = (html: string) =>
  Object.fromEntries(
    [...html.matchAll(/data-testid="live-([^"]+)"([\s\S]*?)<\/article>/g)].map(([, slug, row]) => [
      slug,
      row
        .replace(/^[^>]*>/, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    ]),
  );
const songNamed = (title: string): MusicVideo => ({
  ...video,
  id: title,
  title,
  tags: ['original', title],
});

it('lists the lives it was sung at, once each, newest first (#505)', async () => {
  catalog.more = [songNamed('ビビデバ')];
  const html = await htmlFor('ja', encodeURIComponent('ビビデバ'));
  const lives = livesOf(html);
  expect(Object.keys(lives).slice(0, 5)).toEqual([
    'once-upon-a-stellar',
    'supernova-reboot',
    '6th-fes',
    'supernova',
    // By the day it was sung: Taipei, months after this tour began.
    'world-tour-24',
  ]);
  expect(lives['once-upon-a-stellar']).toMatch(/^2026 09\.09、11\.12 .* 横浜、福岡 星街すいせい$/);
  expect(lives['spectra-of-nova']).toMatch(/ 埼玉、大阪、福岡 星街すいせい ツミキ （大阪）$/);
  expect(html).toContain('セットリストを確認できたライブだけを掲載しています。');
  // Between the videos and the branches.
  expect(html.indexOf('data-testid="song-videos"')).toBeLessThan(
    html.indexOf('data-testid="song-lives"'),
  );
});

it('counts a song named in a medley, and says so (#505)', async () => {
  catalog.more = [songNamed('Newton')];
  const lives = livesOf(await htmlFor('en', 'newton'));
  expect(Object.values(lives).filter((row) => row.includes(' Medley '))).not.toEqual([]);
});

it('says who sang a shared medley, not that each of them sang the song (#505)', async () => {
  catalog.more = [songNamed('失礼しますが、RIP♡')];
  const lives = livesOf(await htmlFor('ja', encodeURIComponent('失礼しますが、rip♡')));
  expect(lives['6th-fes']).toMatch(/メドレー .*メドレーを歌った人： 鷹嶺ルイ 森カリオペ$/);
});

it.each([
  ['zz not sung yet', 'zz-not-sung-yet'],
  // Two songs share this page, so no live can be put on it.
  ['TwiLight', 'twilight'],
])('has no section for %s, which no live can be linked to (#505)', async (title, key) => {
  catalog.more = [songNamed(title)];
  const html = await htmlFor('ja', encodeURIComponent(key));
  expect(html).toContain('data-testid="song-videos"');
  expect(html).not.toContain('data-testid="song-lives"');
});

it('is under the list of songs, and tells search engines the same (#701)', async () => {
  const html = await htmlFor('ja', encodeURIComponent('フォニイ'));
  const trail = /<nav[^>]*data-testid="breadcrumb"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';
  expect([...trail.matchAll(/href="([^"]+)"/g)].map((match) => match[1])).toEqual([
    '/ja',
    '/ja/music',
    '/ja/music/songs',
  ]);
  const names = [...trail.matchAll(/<span[^>]*truncate[^>]*>([^<]+)</g)].map((match) => match[1]);
  expect(names).toEqual(['ホーム', '歌', '曲の一覧', 'フォニイ']);
  const described = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1]))
    .find((data) => data['@type'] === 'BreadcrumbList');
  expect(described.itemListElement.map(({ name }: { name: string }) => name)).toEqual(names);
});
