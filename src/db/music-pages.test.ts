import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { heroArtOf, pickSongHero } from '@/domain/song/song-hero';
import { hubVideos } from '@/domain/song/song-hub';
import type { MusicVideo } from '@/domain/video/music';

import {
  getBranchSongs,
  getSongArts,
  getSongPageData,
  getTalentMusicPageData,
} from './music-pages';

vi.mock('server-only', () => ({}));
// Outside Next there is no cache to configure.
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }));

const reads = vi.hoisted(() => ({
  getMusicCatalog: vi.fn(),
  getTalents: vi.fn(),
  getTalentKaraokeVideos: vi.fn(),
  getTalentSongGains: vi.fn(),
}));
vi.mock('./queries', () => reads);

const video = (
  id: string,
  tags: string[],
  participantIds: string[],
  startedAt = '2025-01-01T00:00:00Z',
): MusicVideo => ({
  id,
  title: id,
  hostId: participantIds[0],
  participantIds,
  startedAt,
  durationMin: 4,
  kind: participantIds.length > 1 ? 'collab' : 'solo',
  tags,
  viewCount: 10,
  likeCount: null,
  commentCount: null,
});

// Newest first, as the catalog gives them.
const CATALOG = [
  video('v5', ['original', 'ビビデバ'], ['hoshimachi-suisei'], '2025-05-01T00:00:00Z'),
  video('v4', ['cover', 'フォニイ'], ['hoshimachi-suisei'], '2025-04-01T00:00:00Z'),
  video('v3', ['cover', 'アイドル'], ['hoshimachi-suisei', 'miko'], '2025-03-01T00:00:00Z'),
  video('v2', ['cover', 'phony'], ['miko'], '2025-02-01T00:00:00Z'),
  video('v1', ['cover', 'アイドル'], ['mori-calliope'], '2025-01-01T00:00:00Z'),
];

beforeEach(() => {
  reads.getMusicCatalog.mockResolvedValue({ videos: CATALOG, statsAsOf: '2025-06-01T00:00:00Z' });
  reads.getTalents.mockResolvedValue(TALENTS);
  reads.getTalentKaraokeVideos.mockResolvedValue([]);
  reads.getTalentSongGains.mockResolvedValue({ v2: { views: 5, days: 7 } });
});

describe('getSongPageData', () => {
  it('holds the videos of one song, whichever spelling they use', async () => {
    const song = await getSongPageData('フォニイ');
    expect(song?.hub.covers.map(({ id }) => id)).toEqual(['v2', 'v4']);
    expect(song?.hub.originals).toEqual([]);
    expect(song?.statsAsOf).toBe('2025-06-01T00:00:00Z');
  });

  it('is null for a song no video has, and for a tag that is not a song', async () => {
    expect(await getSongPageData('no-such-song')).toBeNull();
    expect(await getSongPageData('cover')).toBeNull();
  });
});

describe('getSongArts', () => {
  it('has the picture of every song’s page, under its key', async () => {
    const arts = await getSongArts();
    expect(Object.keys(arts).sort()).toEqual(['アイドル', 'ビビデバ', 'フォニイ']);
    for (const [key, art] of Object.entries(arts)) {
      const song = await getSongPageData(key);
      expect(art, key).toEqual(heroArtOf(pickSongHero(song ? hubVideos(song.hub) : [])));
    }
  });
});

describe('getTalentMusicPageData', () => {
  it('holds their own videos, and how many videos each of those songs has in all', async () => {
    const data = await getTalentMusicPageData('miko');
    expect(data.videos.map(({ id }) => id)).toEqual(['v3', 'v2']);
    expect([...data.songGroups].map(([key, song]) => [key, song.total, song.videos])).toEqual([
      ['フォニイ', 2, [{ id: 'v2' }]],
      ['アイドル', 2, [{ id: 'v3' }]],
    ]);
    expect(data.gains).toEqual({ v2: { views: 5, days: 7 } });
    expect(data.newest).toEqual([]);
  });

  it('gives hololive’s newest songs only to someone with no videos', async () => {
    const data = await getTalentMusicPageData('pekora');
    expect(data.videos).toEqual([]);
    expect(data.songGroups.size).toBe(0);
    expect(data.newest.map(({ id }) => id)).toEqual(['v5', 'v4', 'v3']);
  });
});

it('getBranchSongs counts all of a branch’s songs and holds only the newest', async () => {
  const songs = await getBranchSongs('JP', 2);
  expect(songs.count).toBe(4);
  expect(songs.newest.map(({ id }) => id)).toEqual(['v5', 'v4']);
});

// Read there, the whole catalog would be saved with every one of these pages (#697). No
// other test would notice: the pages look the same.
it.each([
  'music/songs/[songKey]/page.tsx',
  'talents/[talentId]/music/page.tsx',
  'talents/[talentId]/music/song-rows.ts',
  'branches/[branch]/page.tsx',
])('%s does not read the whole catalog itself', (file) => {
  expect(readFileSync(`src/app/[lang]/${file}`, 'utf8')).not.toMatch(
    /getMusicCatalog|getStreams|getDataset/,
  );
});
