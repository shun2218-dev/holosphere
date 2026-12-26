import { beforeEach, expect, it, vi } from 'vitest';

import { LIVES } from '@/data/lives';

import sitemap from './sitemap';

const reads = vi.hoisted(() => ({
  getMusicCatalog: vi.fn(),
  getMusicRankings: vi.fn(),
  getTalentKaraokeVideos: vi.fn(),
  getTalents: vi.fn(),
}));
vi.mock('@/db/queries', () => reads);

const video = (id: string, tags: string[], participantIds = ['miko']) => ({
  id,
  title: id,
  hostId: participantIds[0],
  participantIds,
  kind: 'solo',
  startedAt: '2025-01-01T00:00:00Z',
  tags,
});

beforeEach(() => {
  vi.clearAllMocks();
  reads.getTalents.mockResolvedValue(
    ['miko', 'suisei', 'sora'].map((id) => ({ id, name: id, nameJp: null })),
  );
  reads.getMusicCatalog.mockResolvedValue({
    videos: [video('v1', ['cover', 'ビビデバ'])],
    statsAsOf: null,
  });
  reads.getMusicRankings.mockResolvedValue({ computedAt: '2026-12-26T18:00:00.000Z' });
  reads.getTalentKaraokeVideos.mockImplementation(async (id: string) =>
    id === 'suisei' ? [{ id: 'k1' }] : [],
  );
});

const paths = async () =>
  (await sitemap()).map(({ url }) => decodeURIComponent(new URL(url).pathname));

it('lists every live and today’s songs, in both languages', async () => {
  const listed = await paths();
  for (const { slug } of LIVES) {
    expect(listed).toContain(`/ja/lives/${slug}`);
    expect(listed).toContain(`/en/lives/${slug}`);
  }
  expect(listed.filter((path) => path.startsWith('/ja/music/songs/'))).toEqual([
    '/ja/music/songs/ビビデバ',
  ]);
});

it('lists a music page only for someone with a song or karaoke', async () => {
  const listed = await paths();
  expect(listed).toContain('/ja/talents/sora');
  expect(listed.filter((path) => /^\/ja\/talents\/.*\/music$/.test(path))).toEqual([
    '/ja/talents/miko/music',
    '/ja/talents/suisei/music',
  ]);
  // The catalog already answers for miko.
  expect(reads.getTalentKaraokeVideos.mock.calls.map(([id]) => id)).toEqual(['suisei', 'sora']);
});

it('dates only the pages the nightly job rebuilds', async () => {
  const dated = (await sitemap()).filter(({ lastModified }) => lastModified);
  expect(
    dated.map(({ url }) => new URL(url).pathname).filter((path) => path.startsWith('/ja')),
  ).toEqual(expect.arrayContaining(['/ja', '/ja/music', '/ja/music/songs']));
  expect(dated).toHaveLength(6);
});
