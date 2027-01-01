import { readFileSync } from 'node:fs';

import { beforeEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { SongArt } from '@/domain/song/song-hero';
import { canonicalTagForSongKey } from '@/ingestion/tags';

import { listSongs } from './song-list';

const reads = vi.hoisted(() => ({
  getMusicCatalog: vi.fn(),
  getSongCatalog: vi.fn(),
  getTalents: vi.fn(),
}));
vi.mock('next/cache', () => ({ cacheLife: () => {} }));
vi.mock('./queries', () => reads);

const row = (songKey: string, videoCount = 1) => ({
  songKey,
  displayName: songKey,
  videoCount,
  talentCount: 1,
  art: { videoId: `${songKey}-art`, vertical: false } as SongArt | null,
});
const video = (id: string, tags: string[], participantIds = ['miko']) => ({
  id,
  title: id,
  hostId: participantIds[0],
  participantIds,
  kind: 'solo',
  startedAt: '2025-01-01T00:00:00Z',
  durationMin: 4,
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
  expect(songs.map(({ art }) => art?.videoId)).toEqual(['v1', 'ビビデバ-art']);
});

// From the migration until the nightly job next runs.
it('gives songs without a stored picture the one their page has today (#706)', async () => {
  reads.getSongCatalog.mockResolvedValue([
    { ...row('ビビデバ', 2), art: null },
    { ...row('アイドル'), art: null },
  ]);
  reads.getMusicCatalog.mockResolvedValue({
    videos: [video('v2', ['cover', 'ビビデバ']), video('v1', ['original', 'ビビデバ'])],
    statsAsOf: null,
  });
  // The catalog has lost the second song.
  expect((await listSongs()).map(({ art }) => art)).toEqual([
    { videoId: 'v1', vertical: false },
    null,
  ]);
});

// Without it, the catalog it may read is saved with the page (#697). Vitest ignores it.
it('is cached as a whole', () => {
  expect(readFileSync('src/db/song-list.ts', 'utf8')).toMatch(
    /function listSongs\(\)[^{]*\{\s*'use cache';/,
  );
});
