import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { collectSongHub } from './song-hub';
import { buildStageSongs, pickSongArt } from './song-stage';
import { groupSongs } from './song-tags';

const video = (
  id: string,
  hostId: string,
  day: number,
  { song = 'Song', short = true, with: others = [] as string[] } = {},
): MusicVideo => ({
  id,
  title: id,
  hostId,
  participantIds: [hostId, ...others],
  startedAt: `2024-01-${String(day).padStart(2, '0')}T00:00:00.000Z`,
  durationMin: short ? 1 : 4,
  kind: others.length > 0 ? 'collab' : 'solo',
  tags: ['cover', song],
  viewCount: null,
  likeCount: null,
  commentCount: null,
});
const STOP = new Set(['cover']);

/** No alternate spellings. */
const same = (key: string) => key;

const stageOf = (videos: MusicVideo[], limit: number) =>
  buildStageSongs(groupSongs(videos, STOP, same), STOP, limit, same);

describe('pickSongArt', () => {
  it('shows one picture per talent, in posting order', () => {
    const art = pickSongArt([
      video('d1', 'd', 9),
      video('b1', 'b', 2),
      video('a2', 'a', 3),
      video('a1', 'a', 1),
      video('c1', 'c', 5),
    ]);
    expect(art.map((x) => x.videoId)).toEqual(['a1', 'b1', 'c1']);
  });

  it('fills with landscape pictures, still shown in posting order', () => {
    const art = pickSongArt([
      video('a1', 'a', 1, { short: false }),
      video('b1', 'b', 2),
      video('a2', 'a', 3, { short: false }),
    ]);
    expect(art).toEqual([
      { videoId: 'a1', hostId: 'a', vertical: false },
      { videoId: 'b1', hostId: 'b', vertical: true },
    ]);
  });

  it('has nothing to show without videos', () => {
    expect(pickSongArt([])).toEqual([]);
  });
});

describe('buildStageSongs', () => {
  const many = [1, 2, 3, 4].map((n) => video(`m${n}`, 'a', n, { song: 'Many', with: ['b'] }));
  const wide = ['a', 'b', 'c'].map((host, n) => video(`w${n}`, host, n + 1, { song: 'Wide' }));
  const solo = [video('s1', 'a', 1, { song: 'Solo' })];

  it('puts more talents before more videos, and needs two talents', () => {
    const songs = stageOf([...many, ...wide, ...solo], 4);
    expect(songs.map((s) => [s.displayName, s.talentCount, s.videoCount])).toEqual([
      ['Wide', 3, 3],
      ['Many', 2, 4],
    ]);
  });

  it('agrees with the song page when some videos are gone', () => {
    const catalog = [...wide.slice(0, 2), ...many];
    const [song] = stageOf(catalog, 1);
    expect(song.talentCount).toBe(collectSongHub(catalog, STOP, song.songKey, same)?.talentCount);
  });

  it('moves the next song up when a top song has no videos left', () => {
    expect(stageOf(many, 1).map((s) => s.displayName)).toEqual(['Many']);
  });

  it('counts people who only took part, even in one video', () => {
    const [song] = stageOf([video('x', 'a', 1, { with: ['b'] })], 1);
    expect([song.talentCount, song.videoCount]).toEqual([2, 1]);
  });

  it('is empty without data', () => {
    expect(stageOf([], 4)).toEqual([]);
  });
});
