// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { MusicVideo } from '@/domain/video/music';

import MusicPage, { generateMetadata } from './page';

vi.mock('server-only', () => ({}));

const [FUWAWA, MOCOCO] = ['fuwawa-abyssgard', 'mococo-abyssgard'];

const VIDEOS = vi.hoisted(() => [] as MusicVideo[]);

vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getMusicCatalog: async () => ({ videos: VIDEOS, statsAsOf: null }),
  getMusicRankings: async () => null,
}));

const video = (id: string, participantIds: string[], day: number): MusicVideo => ({
  id,
  title: id,
  hostId: participantIds[0],
  participantIds,
  startedAt: `2026-10-0${day}T00:00:00Z`,
  durationMin: 4,
  kind: participantIds.length > 1 ? 'collab' : 'solo',
  tags: ['cover', '怪物'],
  viewCount: 1000,
  likeCount: null,
  commentCount: null,
});

afterEach(() => {
  VIDEOS.length = 0;
});

const htmlFor = async (q: string, lang = 'ja', filters: Record<string, string> = {}) => {
  const page = await MusicPage({
    params: Promise.resolve({ lang }),
    searchParams: Promise.resolve({ q, ...filters }),
  });
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
};

it('names and links both talents on a video of the shared channel (#532)', async () => {
  VIDEOS.push(video('joint', [FUWAWA, MOCOCO], 1), video('solo', [MOCOCO], 2));
  const html = await htmlFor('怪物');

  const links = [...html.matchAll(/<a[^>]*data-testid="video-card-co-owner-([^"]*)"[^>]*>/g)];
  expect(links.map(([, id]) => id)).toEqual(['joint']);
  expect(links[0][0]).toContain(`href="/ja/talents/${MOCOCO}/music"`);
  expect(html).toContain('最初はフワワ・アビスガードとモココ・アビスガード、');
});

/** The song that the search found. */
const matchOf = (html: string) =>
  /data-testid="song-match-link"[\s\S]*?<\/a>/.exec(html)?.[0] ?? '';

it('shows the video of the song’s page, and still names the first post (#616)', async () => {
  // As アイドル: the first is a Short, then someone else's cover, then their own.
  VIDEOS.push(
    { ...video('short', ['kanata'], 1), durationMin: 1 },
    video('other', [FUWAWA], 2),
    video('full', ['kanata'], 3),
  );
  const html = await htmlFor('怪物');
  const match = matchOf(html);
  expect([...match.matchAll(/data-testid="video-art-([^"]*)"/g)].map(([, id]) => id)).toEqual([
    'full',
  ]);
  expect(/data-testid="backdrop"[\s\S]*?\/vi\/([^/]+)\//.exec(html)?.[1]).toBe('full');
  expect(match).toContain('最初は天音かなた、2026年10月1日');
});

it('names the original in the picture when it is not the first video (#616)', async () => {
  const original = { tags: ['original', '怪物'] };
  VIDEOS.push(video('cover', ['kanata'], 1), { ...video('mv', [FUWAWA, MOCOCO], 2), ...original });
  const match = matchOf(await htmlFor('怪物'));
  expect(match).toContain('data-testid="video-art-mv"');
  expect(match).toContain(
    'オリジナル曲はフワワ・アビスガードとモココ・アビスガード、2026年10月2日',
  );
  expect(match).not.toContain('最初は');
  expect(matchOf(await htmlFor('怪物', 'en'))).toContain(
    'Original by Fuwawa Abyssgard and Mococo Abyssgard, Oct 2, 2026',
  );
});

it('calls the original the first when it is (#616)', async () => {
  VIDEOS.push({ ...video('mv', [FUWAWA], 1), tags: ['original', '怪物'] }, video('b', [MOCOCO], 2));
  expect(matchOf(await htmlFor('怪物'))).toContain('最初はフワワ・アビスガード、2026年10月1日');
});

it('says the count and the order above the list, once (#650)', async () => {
  VIDEOS.push(video('a', [FUWAWA], 1), video('b', [MOCOCO], 2), {
    ...video('c', [MOCOCO], 3),
    tags: ['original', '怪物'],
  });
  const line = (html: string) =>
    /data-testid="list-count"[\s\S]*?<\/p>/.exec(html)?.[0].replace(/<[^>]*>/g, ' ') ?? null;

  const all = await htmlFor('');
  expect(line(all)).toMatch(/3本\s+新しい順/);
  expect(all.indexOf('data-testid="list-count"')).toBeLessThan(all.indexOf('video-grid"'));
  expect(all).not.toContain('動画 3本</h2>');
  expect(line(await htmlFor('', 'en'))).toMatch(/3 videos\s+Newest first/);
  // It follows the filters.
  expect(line(await htmlFor('', 'ja', { type: 'original' }))).toMatch(/1本\s+新しい順/);

  // After a search the heading has it instead.
  const found = await htmlFor('怪物');
  expect(line(found)).toBeNull();
  expect(found).toContain('動画 3本</h2>');
});

it('shows 歌い継がれた曲 with the picture of the song’s page and its first posters (#652)', async () => {
  VIDEOS.push(
    { ...video('short', ['kanata'], 1), durationMin: 1 },
    video('full', ['kanata'], 2),
    video('v3', [FUWAWA], 3),
    video('v4', [MOCOCO], 4),
    video('v5', ['pekora'], 5),
  );
  const board = (await htmlFor('')).split('data-testid="music-passed-down"')[1];
  expect(board).toMatch(/data-testid="song-row-[^"]*"[\s\S]*?data-testid="video-art-full"/);
  expect(board).toContain('動画5本、4人');
  expect(board).toContain('天音かなた、フワワ・アビスガード、モココ・アビスガード ほか1人');
});

it('has no count over an empty list (#650)', async () => {
  const html = await htmlFor('');
  expect(html).toContain('data-testid="video-grid-empty"');
  expect(html).not.toContain('data-testid="list-count"');
});

it.each([
  ['ja', 'ホロライブの歌 — HoloSphere'],
  ['en', 'Music — HoloSphere'],
])('says whose songs they are in the %s page title (#658)', async (lang, title) => {
  const metadata = await generateMetadata({
    params: Promise.resolve({ lang }),
    searchParams: Promise.resolve({}),
  } as Parameters<typeof generateMetadata>[0]);
  expect(JSON.stringify(metadata.title)).toContain(lang === 'ja' ? 'ホロライブの歌' : 'Music');
  expect(metadata.openGraph?.title).toBe(title);
});
