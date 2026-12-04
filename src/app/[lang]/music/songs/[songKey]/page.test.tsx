// @vitest-environment node
import { expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { MusicVideo } from '@/domain/video/music';

import SongHubPage, { generateStaticParams } from './page';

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

vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getMusicCatalog: async () => ({ videos: [video], statsAsOf: null }),
}));

const pageFor = (songKey: string) =>
  SongHubPage({
    params: Promise.resolve({ lang: 'en', songKey }),
    searchParams: Promise.resolve({}),
  });

// The page itself throws, not a part of it under `<Suspense>`: only then is the
// status a real 404 (#284).
it.each([
  'definitely-not-a-real-song-xyz',
  // A category tag, which never makes a hub.
  'cover',
  // Normalizes to nothing.
  '---',
])('/en/music/songs/%s is not found before anything streams', async (songKey) => {
  await expect(pageFor(songKey)).rejects.toMatchObject({
    digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
  });
});

it('lets a song in the catalog through', async () => {
  await expect(pageFor(encodeURIComponent('フォニイ'))).resolves.toBeTruthy();
});

it('prerenders only a placeholder that is never a song', async () => {
  const params = generateStaticParams();
  expect(params).toHaveLength(1);
  await expect(pageFor(params[0].songKey)).rejects.toMatchObject({
    digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
  });
});
