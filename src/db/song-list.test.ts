import { beforeEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { canonicalTagForSongKey } from '@/ingestion/tags';

import { listSongs } from './song-list';

const reads = vi.hoisted(() => ({
  getMusicCatalog: vi.fn(),
  getSongCatalog: vi.fn(),
  getTalents: vi.fn(),
}));
vi.mock('./queries', () => reads);

const row = (songKey: string, videoCount = 1) => ({
  songKey,
  displayName: songKey,
  videoCount,
  talentCount: 1,
});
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
  reads.getTalents.mockResolvedValue(TALENTS);
});

it('gives the stored songs as they are, without reading the whole catalog', async () => {
  const stored = [row('ビビデバ', 5)];
  reads.getSongCatalog.mockResolvedValue(stored);
  expect(await listSongs()).toBe(stored);
  expect(reads.getMusicCatalog).not.toHaveBeenCalled();
});

it('replaces a row stored under an old spelling with today’s numbers', async () => {
  // Two spellings of one song, which the nightly job now stores under the Japanese one.
  expect(canonicalTagForSongKey('phony')).toBe('フォニイ');
  reads.getSongCatalog.mockResolvedValue([row('phony', 1), row('ビビデバ', 1)]);
  reads.getMusicCatalog.mockResolvedValue({
    videos: [video('v1', ['cover', 'phony']), video('v2', ['cover', 'フォニイ'], ['suisei'])],
    statsAsOf: null,
  });
  const songs = await listSongs();
  expect(songs.map(({ videoCount, talentCount }) => [videoCount, talentCount])).toEqual([
    [2, 2],
    [1, 1],
  ]);
  expect(songs[0].displayName).toBe('フォニイ');
});
