// @vitest-environment node
import { expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';

import TalentMusicPage, { generateMetadata } from './page';

vi.mock('server-only', () => ({}));

const reads = vi.hoisted(() => ({ catalog: 0 }));

vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getTalentKaraokeVideos: async () => [],
  getMusicCatalog: async () => {
    reads.catalog += 1;
    return { videos: [], statsAsOf: null };
  },
}));

const pageFor = (talentId: string) =>
  TalentMusicPage({
    params: Promise.resolve({ lang: 'en', talentId }),
    searchParams: Promise.resolve({}),
  });

// The page itself throws, not a part of it under `<Suspense>`: only then is the
// status a real 404 (#284).
it.each([
  'no-such-talent',
  // The real id is `pekora`.
  'usada-pekora',
  // Not decodable: no talent, and no crash.
  '%E0%A4%A',
])('/en/talents/%s/music is not found before anything streams', async (talentId) => {
  await expect(pageFor(talentId)).rejects.toMatchObject({
    digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
  });
  expect(reads.catalog).toBe(0);
});

it('checks a known id on the roster alone, and leaves the catalog to the stream', async () => {
  await expect(pageFor('pekora')).resolves.toBeTruthy();
  expect(reads.catalog).toBe(0);
});

it('gives a not-found title to an id that cannot be decoded, without throwing', async () => {
  const metadata = await generateMetadata({
    params: Promise.resolve({ lang: 'en', talentId: '%E0%A4%A' }),
    searchParams: Promise.resolve({}),
  });
  expect(metadata.title).toBe('Talent not found');
  expect(reads.catalog).toBe(0);
});
