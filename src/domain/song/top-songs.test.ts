import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { buildTopSongs, TOP_SONGS_SIZE } from './top-songs';

const makeVideo = (
  id: string,
  viewCount: number | null,
  startedAt = '2024-01-01T00:00:00.000Z',
): MusicVideo => ({
  id,
  title: `Song ${id}`,
  hostId: 'talent',
  participantIds: ['talent'],
  startedAt,
  durationMin: 4,
  kind: 'solo',
  tags: ['original', `song-${id}`],
  viewCount,
  likeCount: null,
  commentCount: null,
});

describe('buildTopSongs', () => {
  it('ranks by views descending, 1-based, capped at TOP_SONGS_SIZE', () => {
    const videos = [
      makeVideo('a', 100),
      makeVideo('b', 900),
      makeVideo('c', 500),
      makeVideo('d', 700),
      makeVideo('e', 300),
      makeVideo('f', 200),
    ];
    const rows = buildTopSongs(videos);
    expect(rows).toHaveLength(TOP_SONGS_SIZE);
    expect(rows.map((row) => row.video.id)).toEqual(['b', 'd', 'c', 'e', 'f']);
    expect(rows.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it('breaks view-count ties chronologically (earlier first), deterministically', () => {
    const early = makeVideo('early', 500, '2020-01-01T00:00:00.000Z');
    const late = makeVideo('late', 500, '2023-01-01T00:00:00.000Z');
    expect(buildTopSongs([late, early]).map((row) => row.video.id)).toEqual(['early', 'late']);
    expect(buildTopSongs([early, late]).map((row) => row.video.id)).toEqual(['early', 'late']);
  });

  it('never ranks hidden view counts; they pad the tail unranked', () => {
    const rows = buildTopSongs([makeVideo('a', 100), makeVideo('b', null), makeVideo('c', 50)]);
    expect(rows.map((row) => [row.video.id, row.rank])).toEqual([
      ['a', 1],
      ['c', 2],
      ['b', null],
    ]);
  });

  it('shows an all-hidden catalog unranked instead of empty (QA edge case)', () => {
    const rows = buildTopSongs([makeVideo('a', null), makeVideo('b', null)]);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.rank === null)).toBe(true);
  });

  it('returns fewer rows than n when the catalog is small', () => {
    expect(buildTopSongs([makeVideo('a', 10)])).toHaveLength(1);
  });

  it('returns [] for an empty catalog or non-positive n', () => {
    expect(buildTopSongs([])).toEqual([]);
    expect(buildTopSongs([makeVideo('a', 10)], 0)).toEqual([]);
  });
});
