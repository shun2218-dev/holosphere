// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { MusicVideo } from '@/domain/video/music';

import NotFound from '../../../not-found';
import TalentMusicPage, { generateMetadata } from './page';

vi.mock('server-only', () => ({}));

const reads = vi.hoisted(() => ({ catalog: 0, videos: [] as MusicVideo[] }));

vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getTalentKaraokeVideos: async () => [],
  getTalentSongGains: async () => ({}),
  getLatestStreamDate: async () => '2026-10-25T12:00:00Z',
  getTalentRecentStreams: async () => [],
  getMusicCatalog: async () => {
    reads.catalog += 1;
    return { videos: reads.videos, statsAsOf: null };
  },
}));
// The list's "more" button asks the router; nothing is clicked here.
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

afterEach(() => {
  reads.videos = [];
});

const pageFor = (talentId: string) =>
  TalentMusicPage({
    params: Promise.resolve({ lang: 'en', talentId }),
    searchParams: Promise.resolve({}),
  });

// The page itself is the not-found view, not a part of it under `<Suspense>`, and the
// metadata calls `notFound()`: together they make a real 404 (#284, `missing/page.tsx`).
it.each([
  'no-such-talent',
  // The real id is `pekora`.
  'usada-pekora',
  // Not decodable: no talent, and no crash.
  '%E0%A4%A',
])('/en/talents/%s/music is not found before anything streams', async (talentId) => {
  expect(await pageFor(talentId)).toEqual(<NotFound />);
  expect(reads.catalog).toBe(0);
});

it('checks a known id on the roster alone, and leaves the catalog to the stream', async () => {
  await expect(pageFor('pekora')).resolves.toBeTruthy();
  expect(reads.catalog).toBe(0);
});

it('answers 404 from the metadata, without reading songs for an id that cannot be decoded', async () => {
  const metadataFor = (talentId: string) =>
    generateMetadata({
      params: Promise.resolve({ lang: 'en', talentId }),
      searchParams: Promise.resolve({}),
    });
  const notFound = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };
  await expect(metadataFor('%E0%A4%A')).rejects.toMatchObject(notFound);
  expect(reads.catalog).toBe(0);
  await expect(metadataFor('no-such-talent')).rejects.toMatchObject(notFound);
});

/** One of Pekora's songs, posted at noon in Japan on `day`. */
const song = (id: string, day: string, kind: 'original' | 'cover'): MusicVideo => ({
  id,
  title: `Song ${id}`,
  hostId: 'pekora',
  participantIds: ['pekora'],
  startedAt: `${day}T03:00:00Z`,
  durationMin: 4,
  kind: 'solo',
  tags: [kind, `song-${id}`],
  viewCount: 1000,
  likeCount: null,
  commentCount: null,
});

it('says what kinds their songs are, with the count and the newest year of the list (#445)', async () => {
  reads.videos = [
    song('a', '2026-06-01', 'original'),
    song('b', '2026-05-01', 'original'),
    song('c', '2026-04-01', 'cover'),
    song('d', '2024-04-01', 'cover'),
  ];
  const page = await TalentMusicPage({
    params: Promise.resolve({ lang: 'ja', talentId: 'pekora' }),
    searchParams: Promise.resolve({}),
  });
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  const html = (await new Response(stream).text()).replaceAll('<!-- -->', '');
  const summary = /data-testid="talent-music-summary"[^>]*>([\s\S]*?)<\/p>/
    .exec(html)?.[1]
    .replace(/<[^>]+>/g, '');
  // The big count, and the list's first year with its count.
  expect(/data-testid="talent-music-count">([^<]+)</.exec(html)?.[1]).toBe('4');
  expect(html).toMatch(/>2026年<[\s\S]*?>3本</);
  expect(summary).toBe(
    '兎田ぺこらの歌は、オリジナル曲と歌ってみたが2本ずつ。2026年に出た3本は、オリジナル曲が2本、歌ってみたが1本です。',
  );
});

it('says "1 video" for a year with one song, and "2 videos" for two, in English (#362)', async () => {
  reads.videos = [
    song('a', '2026-06-01', 'original'),
    song('b', '2026-05-01', 'cover'),
    song('c', '2025-04-01', 'cover'),
  ];
  const stream = await renderToReadableStream(await pageFor('pekora'));
  await stream.allReady;
  const html = (await new Response(stream).text()).replaceAll('<!-- -->', '');
  expect(html).toMatch(/>2026<[\s\S]*?>2 videos</);
  expect(html).toMatch(/>2025<[\s\S]*?>1 video</);
  expect(html).not.toContain('1 videos');
});
