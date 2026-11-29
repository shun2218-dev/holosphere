import { describe, expect, it } from 'vitest';

import { buildStageSongs, pickSongArt } from './song-stage';

const short = { tags: ['cover', 'shorts'], durationMin: 1, title: '' };
const long = { tags: ['cover'], durationMin: 4, title: '' };
const ref = (videoId: string, hostId: string, day: number) => ({
  videoId,
  hostId,
  startedAt: `2024-01-${String(day).padStart(2, '0')}T00:00:00.000Z`,
});

describe('pickSongArt', () => {
  it('shows one picture per talent, in posting order', () => {
    const catalog = new Map([
      ['a1', short],
      ['a2', short],
      ['b1', short],
      ['c1', short],
      ['d1', short],
    ]);
    const art = pickSongArt(
      [
        ref('d1', 'd', 9),
        ref('b1', 'b', 2),
        ref('a2', 'a', 3),
        ref('a1', 'a', 1),
        ref('c1', 'c', 5),
      ],
      catalog,
    );
    expect(art.map((x) => x.videoId)).toEqual(['a1', 'b1', 'c1']);
  });

  it('fills the remaining places with landscape pictures', () => {
    const catalog = new Map([
      ['a1', long],
      ['b1', short],
      ['a2', long],
    ]);
    const art = pickSongArt([ref('a1', 'a', 1), ref('b1', 'b', 2), ref('a2', 'a', 3)], catalog);
    expect(art).toEqual([
      { videoId: 'b1', hostId: 'b', vertical: true },
      { videoId: 'a1', hostId: 'a', vertical: false },
    ]);
  });

  it('skips videos that are no longer in the catalog', () => {
    expect(pickSongArt([ref('gone', 'a', 1)], new Map())).toEqual([]);
  });
});

describe('buildStageSongs', () => {
  it('keeps the given order and drops songs without a picture', () => {
    const song = (songKey: string, videoId: string) => ({
      songKey,
      displayName: songKey,
      videoCount: 1,
      talentCount: 1,
      videos: [ref(videoId, 'a', 1)],
    });
    const songs = buildStageSongs(
      [song('two', 'v2'), song('none', 'gone'), song('one', 'v1')],
      new Map([
        ['v1', short],
        ['v2', long],
      ]),
    );
    expect(songs.map((s) => s.songKey)).toEqual(['two', 'one']);
  });
});
