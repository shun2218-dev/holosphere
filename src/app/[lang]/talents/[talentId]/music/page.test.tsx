// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { MusicVideo } from '@/domain/video/music';

import NotFound from '../../../not-found';
import TalentMusicPage, { generateMetadata } from './page';

vi.mock('server-only', () => ({}));
// Outside Next there is no cache to configure.
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }));

const reads = vi.hoisted(() => ({
  catalog: 0,
  videos: [] as MusicVideo[],
  /** Videos on the talent's own channel. */
  own: [] as { id: string }[],
}));

vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getTalentKaraokeVideos: async () => [],
  getTalentSongGains: async () => ({}),
  getLatestStreamDate: async () => '2026-10-25T12:00:00Z',
  getTalentRecentStreams: async () => reads.own,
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
  reads.own = [];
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
  await expect(pageFor('pekora')).resolves.not.toEqual(<NotFound />);
  expect(reads.catalog).toBe(0);
});

it('answers 404 from the metadata, without reading songs', async () => {
  const metadataFor = (talentId: string) =>
    generateMetadata({
      params: Promise.resolve({ lang: 'en', talentId }),
      searchParams: Promise.resolve({}),
    });
  const notFound = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };
  await expect(metadataFor('%E0%A4%A')).rejects.toMatchObject(notFound);
  await expect(metadataFor('no-such-talent')).rejects.toMatchObject(notFound);
  expect(reads.catalog).toBe(0);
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
    '兎田ぺこらの歌は、オリジナル曲と歌ってみたが2本ずつです。2026年に出た3本は、オリジナル曲が2本、歌ってみたが1本です。',
  );
});

it('has the title and the count before the list, which waits for the query (#618)', async () => {
  reads.videos = [song('a', '2026-06-01', 'original'), song('b', '2026-05-01', 'cover')];
  let query: (value: Record<string, never>) => void = () => {};
  const page = await TalentMusicPage({
    params: Promise.resolve({ lang: 'ja', talentId: 'pekora' }),
    searchParams: new Promise((resolve) => {
      query = resolve;
    }),
  });
  const reader = (await renderToReadableStream(page)).getReader();
  const decoder = new TextDecoder();
  let html = '';
  // What is sent while the query is still unknown.
  while (!html.includes('data-loading-placeholder')) {
    const { done, value } = await reader.read();
    if (done) break;
    html += decoder.decode(value, { stream: true });
  }
  expect(html).toMatch(/<h1[^>]*>兎田ぺこらの歌/);
  expect(html).toMatch(/data-testid="talent-music-count">2</);
  expect(html).toContain('data-testid="talent-music-summary"');
  expect(html).not.toContain('data-testid="talent-songs"');

  query({});
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    html += decoder.decode(next.value, { stream: true });
  }
  expect(html).toContain('data-testid="talent-songs"');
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

it('names no other channel on a song of both on the shared channel (#532)', async () => {
  const [fuwawa, mococo] = ['fuwawa-abyssgard', 'mococo-abyssgard'];
  reads.videos = [
    { ...song('joint', '2026-06-01', 'cover'), hostId: fuwawa, participantIds: [fuwawa, mococo] },
    { ...song('guest', '2026-05-01', 'cover'), participantIds: ['pekora', mococo] },
  ];
  const stream = await renderToReadableStream(await pageFor(mococo));
  await stream.allReady;
  const html = (await new Response(stream).text()).replaceAll('<!-- -->', '');
  expect(html).toContain('Song joint');
  expect(html).toContain('on Usada Pekora&#x27;s channel');
  expect(html).not.toContain('on Fuwawa');
});

it('says that 歌のあゆみ has no songs for someone with only Shorts, once (#529)', async () => {
  reads.videos = [{ ...song('short', '2026-06-01', 'cover'), durationMin: 1 }];
  reads.own = [{ id: 'short' }];
  const page = await TalentMusicPage({
    params: Promise.resolve({ lang: 'ja', talentId: 'pekora' }),
    searchParams: Promise.resolve({}),
  });
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  const html = (await new Response(stream).text()).replaceAll('<!-- -->', '');
  expect(html).toContain('>歌のあゆみに掲載できる歌はまだありません。<');
  // The list opens on their Shorts, so it has something and says nothing.
  expect(html).toContain('Song short');
  expect(html).not.toContain('この条件に合う動画はありません。');
});

it('leaves an empty 歌のあゆみ out for someone only on other channels, and keeps a full one (#529)', async () => {
  const guest = { participantIds: ['pekora', 'miko'] };
  const htmlOf = async () => {
    const stream = await renderToReadableStream(await pageFor('miko'));
    await stream.allReady;
    return (await new Response(stream).text()).replaceAll('<!-- -->', '');
  };
  reads.videos = [{ ...song('short', '2026-06-01', 'cover'), ...guest, durationMin: 1 }];
  const onlyShorts = await htmlOf();
  expect(onlyShorts).not.toContain('data-testid="song-steps"');
  // The page still has their list.
  expect(onlyShorts).toContain('Song short');

  reads.videos = [{ ...song('cover', '2026-06-01', 'cover'), ...guest }];
  const withSong = await htmlOf();
  expect(withSong).toContain('data-testid="song-step-cover"');
  expect(withSong).not.toContain('data-testid="song-steps-empty"');
});
