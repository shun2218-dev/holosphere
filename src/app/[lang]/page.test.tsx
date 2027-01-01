// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { StoredSong } from '@/domain/song/stored-songs';

import Home from './page';

vi.mock('server-only', () => ({}));

const data = vi.hoisted(() => ({ songs: [] as StoredSong[] }));

vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getMusicCatalog: async () => ({ videos: [], statsAsOf: null }),
  getSongCatalog: async () => data.songs,
  getMusicRankings: async () => ({
    observationStart: null,
    rising7d: [],
    rising30d: [],
    newArrivals: [],
    computedAt: null,
  }),
}));

afterEach(() => {
  data.songs = [];
});

const htmlOf = async (lang: string) => {
  const stream = await renderToReadableStream(await Home({ params: Promise.resolve({ lang }) }));
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
};

const summaryOf = (html: string) =>
  /data-testid="home-summary"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1].replace(/<[^>]+>/g, '');

/** `count` songs, as the nightly job stores them. */
const songs = (count: number): StoredSong[] =>
  Array.from({ length: count }, (_, index) => ({
    songKey: `song-${index}`,
    displayName: `Song ${index}`,
    videoCount: 2,
    art: null,
    talentCount: 2,
  }));

it('says how many songs there are to search, the すべての曲 link’s number (#445)', async () => {
  data.songs = songs(2949);
  const html = await htmlOf('ja');
  const link = /href="\/ja\/music\/songs">すべての曲 ([^<]+)</.exec(html)?.[1];
  expect(link).toBe('2,949');
  expect(summaryOf(html)).toBe(
    `ホロライブのタレントが歌ってきた${link}曲を、曲名やタレント名から探せます。`,
  );
});

it('says it in English, and nothing with no songs yet (#445)', async () => {
  data.songs = songs(12);
  expect(summaryOf(await htmlOf('en'))).toBe(
    'Search the 12 songs hololive talents have sung, by song title or talent name.',
  );
  data.songs = [];
  expect(await htmlOf('ja')).not.toContain('data-testid="home-summary"');
});

it('says that there are no new or rising songs, without their notes and links (#529)', async () => {
  const html = await htmlOf('ja');
  expect(html).toContain('data-testid="new-songs-empty"');
  expect(html).toContain('>新しい歌はまだありません。<');
  expect(html).toContain('>現在、再生数が伸びている歌はありません。<');
  expect(html).not.toContain('新しい順にすべて見る');
  expect(html).not.toContain('に集計。');
});
