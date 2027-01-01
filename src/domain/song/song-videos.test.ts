import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { listSongVideos, SONG_KINDS } from './song-videos';

const video = (
  id: string,
  { day = 1, tags = ['cover'], title = id, min = 4, views = null as number | null } = {},
): MusicVideo => ({
  id,
  title,
  hostId: 'a',
  participantIds: ['a'],
  startedAt: `2024-01-0${day}T00:00:00.000Z`,
  durationMin: min,
  kind: 'solo',
  tags,
  viewCount: views,
  likeCount: null,
  commentCount: null,
});

const GROUP = [
  video('cover', { day: 3, views: 5 }),
  video('original', { day: 1, tags: ['original'], views: 9 }),
  video('short', { day: 2, min: 1 }),
  video('karaoke', { day: 5, tags: ['cover', 'singing_stream'], min: 90 }),
  video('dance', { day: 4, title: '踊ってみた', min: 1 }),
];
const ids = (list: ReturnType<typeof listSongVideos>) => list.videos.map((v) => v.id);

describe('listSongVideos', () => {
  it('lists every video in posting order by default', () => {
    const list = listSongVideos(GROUP, { sort: 'chrono' });
    expect(ids(list)).toEqual(['original', 'short', 'cover', 'dance', 'karaoke']);
    expect(list.total).toBe(5);
  });

  it('gives each kind the count its own list has, and they add up', () => {
    const { counts, total } = listSongVideos(GROUP, { sort: 'chrono' });
    for (const kind of SONG_KINDS) {
      expect(listSongVideos(GROUP, { sort: 'chrono', kind }).videos).toHaveLength(counts[kind]);
    }
    expect(counts.original + counts.cover + counts.dance).toBe(total);
  });

  it('keeps what older filter links asked for', () => {
    expect(ids(listSongVideos(GROUP, { sort: 'chrono', shorts: 'only' }))).toEqual([
      'short',
      'dance',
    ]);
    expect(ids(listSongVideos(GROUP, { sort: 'chrono', shorts: 'include' }))).toEqual([
      'original',
      'short',
      'cover',
      'dance',
    ]);
    expect(ids(listSongVideos(GROUP, { sort: 'chrono', karaoke: true }))).toEqual([
      'original',
      'cover',
      'karaoke',
    ]);
  });

  it('takes a karaoke Short for a Short (#708)', () => {
    const group = [
      video('both', { day: 1, title: '歌枠', tags: ['cover', 'singing_stream'], min: 1 }),
    ];
    expect(ids(listSongVideos(group, { sort: 'chrono', shorts: 'include' }))).toEqual(['both']);
    expect(ids(listSongVideos(group, { sort: 'chrono', karaoke: true }))).toEqual([]);
  });

  it('sorts by views with unknown counts last, never as zero', () => {
    expect(ids(listSongVideos(GROUP, { sort: 'views' })).slice(0, 2)).toEqual([
      'original',
      'cover',
    ]);
  });

  it('is empty without videos', () => {
    expect(listSongVideos([], { sort: 'chrono' })).toMatchObject({ videos: [], total: 0 });
  });
});
