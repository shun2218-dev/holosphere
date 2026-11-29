import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { buildMusicHighlights } from './music-highlights';

const video = (id: string, day: number, over: Partial<MusicVideo> = {}): MusicVideo => ({
  id,
  title: id,
  hostId: 'me',
  participantIds: ['me'],
  startedAt: `2024-01-${String(day).padStart(2, '0')}T00:00:00.000Z`,
  durationMin: 4,
  kind: 'solo',
  tags: ['cover'],
  viewCount: 100,
  likeCount: null,
  commentCount: null,
  ...over,
});
const ids = (list: readonly { id: string }[]) => list.map((v) => v.id);

describe('buildMusicHighlights', () => {
  it('ranks only songs with a known view count, without Shorts, karaoke or dance', () => {
    const { top, hasSongs } = buildMusicHighlights(
      [
        video('low', 1, { viewCount: 1 }),
        video('high', 2, { viewCount: 9 }),
        video('hidden', 3, { viewCount: null }),
        video('short', 4, { durationMin: 1, viewCount: 99 }),
        video('karaoke', 5, { durationMin: 90, viewCount: 99 }),
        video('dance', 6, { title: '踊ってみた', viewCount: 99 }),
      ],
      'me',
    );
    expect(ids(top)).toEqual(['high', 'low']);
    expect(hasSongs).toBe(true);
  });

  it('lists the newest originals, without Shorts', () => {
    const original = (id: string, day: number, over = {}) =>
      video(id, day, { tags: ['original'], ...over });
    const { originals } = buildMusicHighlights(
      [1, 2, 3, 4, 5]
        .map((day) => original(`o${day}`, day))
        .concat(original('short', 9, { durationMin: 1 }), video('cover', 8)),
      'me',
    );
    expect(ids(originals)).toEqual(['o5', 'o4', 'o3', 'o2']);
  });

  it('shows two vertical pictures from their own channel, newest first', () => {
    const short = (id: string, day: number, hostId = 'me') =>
      video(id, day, { durationMin: 1, hostId });
    const { art } = buildMusicHighlights(
      [short('s1', 1), short('s2', 2), short('s3', 3), short('guest', 9, 'x'), video('wide', 8)],
      'me',
    );
    expect(art).toEqual([
      { videoId: 's3', vertical: true },
      { videoId: 's2', vertical: true },
    ]);
  });

  it('falls back to one landscape picture, then none', () => {
    const wide = [video('w1', 1), video('w2', 2)];
    expect(buildMusicHighlights(wide, 'me').art).toEqual([{ videoId: 'w2', vertical: false }]);
    expect(buildMusicHighlights([video('guest', 1, { hostId: 'x' })], 'me').art).toEqual([]);
    expect(buildMusicHighlights([], 'me')).toEqual({
      hasSongs: false,
      top: [],
      originals: [],
      art: [],
    });
  });

  it('counts a Short as a song, but not a dance cover', () => {
    const hasSongs = (over: Partial<MusicVideo>) =>
      buildMusicHighlights([video('a', 1, over)], 'me').hasSongs;
    expect(hasSongs({ durationMin: 1 })).toBe(true);
    expect(hasSongs({ title: '踊ってみた' })).toBe(false);
  });

  it('leaves out a video tagged only as dance, but keeps one tagged as sung too', () => {
    const { top } = buildMusicHighlights(
      [video('dance', 1, { tags: ['dance'] }), video('both', 2, { tags: ['dance', 'cover'] })],
      'me',
    );
    expect(ids(top)).toEqual(['both']);
  });

  it('leaves karaoke and dance out of the originals too', () => {
    const { originals } = buildMusicHighlights(
      [
        video('karaoke', 1, { tags: ['original'], durationMin: 90 }),
        video('dance', 2, { tags: ['original'], title: '踊ってみた' }),
        video('song', 3, { tags: ['original'] }),
      ],
      'me',
    );
    expect(ids(originals)).toEqual(['song']);
  });
});
