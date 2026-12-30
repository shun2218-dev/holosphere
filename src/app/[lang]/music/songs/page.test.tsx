// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import type { StoredSong } from '@/domain/song/stored-songs';

import SongsPage from './page';

const SONGS = vi.hoisted(() => [] as StoredSong[]);

vi.mock('server-only', () => ({}));
vi.mock('@/db/song-list', () => ({ listSongs: async () => SONGS }));

const htmlFor = async (lang: string, count: number) => {
  SONGS.splice(
    0,
    SONGS.length,
    ...Array.from({ length: count }, (_, index) => ({
      songKey: `song-${index}`,
      displayName: `Song ${index}`,
      videoCount: 3,
      talentCount: 2,
    })),
  );
  const page = await SongsPage({
    params: Promise.resolve({ lang }),
    searchParams: Promise.resolve({}),
  });
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
};

/** The words of the line above the list. */
const countLine = (html: string) => {
  const line = /<p[^>]*data-testid="list-count"[^>]*>(.*?)<\/p>/.exec(html)?.[1];
  return line === undefined ? null : [...line.matchAll(/>([^<]+)</g)].map(([, text]) => text);
};

it.each([
  ['ja', 1516, ['1,516曲', '動画が多い順']],
  ['ja', 1, ['1曲', '動画が多い順']],
  ['en', 1516, ['1,516 songs', 'Most videos first']],
  ['en', 1, ['1 song', 'Most videos first']],
])('/%s with %d: says how many songs and their order, above the list (#650)', async (lang, count, words) => {
  const html = await htmlFor(lang, count);
  expect(countLine(html)).toEqual(words);
  expect(html.indexOf('data-testid="list-count"')).toBeLessThan(html.indexOf('Song 0'));
});

it.each(['ja', 'en'])('/%s without songs: only says so (#650)', async (lang) => {
  const html = await htmlFor(lang, 0);
  expect(countLine(html)).toBeNull();
  expect(html).toContain('data-testid="songs-empty"');
});
