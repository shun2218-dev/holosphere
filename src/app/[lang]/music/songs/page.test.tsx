// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import type { StoredSong } from '@/domain/song/stored-songs';

import SongsPage from './page';

const SONGS = vi.hoisted(() => [] as StoredSong[]);
// The second song is a Short, and the catalog has lost the third.
const getSongArts = vi.hoisted(() =>
  vi.fn(async () => ({
    'song-0': { videoId: 'v0', vertical: false },
    'song-1': { videoId: 'v1', vertical: true },
  })),
);

vi.mock('server-only', () => ({}));
vi.mock('@/db/music-pages', () => ({ getSongArts }));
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

it('shows each song’s picture, and the first one behind the page (#652)', async () => {
  const html = await htmlFor('ja', 3);
  const art = (index: number) =>
    html
      .split(`data-testid="song-row-song-${index}"`)[1]
      .match(/data-testid="video-art-([^"]*)"/)?.[1];
  expect([art(0), art(1), art(2)]).toEqual(['v0', 'v1', '']);
  expect(html).toMatch(/data-testid="backdrop"[\s\S]*?\/vi\/v0\/mqdefault\.jpg/);
  expect(html).toContain('動画3本、2人');
});

// Read before the URL, every song's picture would be saved with the prerendered page (#697).
it('reads the pictures only once the URL is known (#652)', async () => {
  await htmlFor('ja', 3);
  expect(getSongArts).toHaveBeenCalled();
  getSongArts.mockClear();

  let open = (_: Record<string, string>) => {};
  const page = await SongsPage({
    params: Promise.resolve({ lang: 'ja' }),
    searchParams: new Promise((resolve) => {
      open = resolve;
    }),
  });
  const stream = await renderToReadableStream(page);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(getSongArts).not.toHaveBeenCalled();

  open({});
  await stream.allReady;
  expect(getSongArts).toHaveBeenCalled();
});
