import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { primarySongKeyOf } from './cover-counts';
import { groupSongs } from './song-tags';

/** No alternate spellings. */
const same = (key: string) => key;

const countsOf = (...args: Parameters<typeof groupSongs>) =>
  new Map([...groupSongs(...args)].map(([key, { videos }]) => [key, videos.length]));

const STOPLIST = new Set(['cover', 'original', 'pekora', 'marine']);

const video = (id: string, tags: string[]): MusicVideo =>
  ({
    id,
    title: id,
    hostId: 'pekora',
    startedAt: '2024-01-01T00:00:00Z',
    durationMin: 4,
    kind: 'solo',
    participantIds: ['pekora'],
    tags,
    viewCount: null,
    likeCount: null,
    commentCount: null,
    musicKind: 'cover',
  }) as unknown as MusicVideo;

describe('groupSongs, by video count', () => {
  it('counts every video carrying a song key, itself included', () => {
    const counts = countsOf(
      [
        video('a', ['cover', 'フォニイ']),
        video('b', ['cover', 'フォニイ']),
        video('c', ['cover', 'KING']),
      ],
      STOPLIST,
      same,
    );
    expect(counts.get('フォニイ')).toBe(2);
    expect(counts.get('king')).toBe(1); // songKeyFromTag lowercases
  });

  it('counts each song of a medley separately', () => {
    const counts = countsOf([video('a', ['cover', 'フォニイ', 'KING'])], STOPLIST, same);
    expect(counts.get('フォニイ')).toBe(1);
    expect(counts.get('king')).toBe(1); // songKeyFromTag lowercases
  });

  it('ignores stoplisted tags — a category is not a song', () => {
    const counts = countsOf([video('a', ['cover', 'pekora'])], STOPLIST, same);
    expect(counts.size).toBe(0);
  });

  it('never counts under an empty key when a tag reduces to nothing', () => {
    const counts = countsOf([video('a', ['cover', '   '])], STOPLIST, same);
    expect(counts.has('')).toBe(false);
  });

  it('returns an empty map for an empty catalog', () => {
    expect(countsOf([], STOPLIST, same).size).toBe(0);
  });
});

describe('primarySongKeyOf', () => {
  it('returns the first tag that names a song', () => {
    expect(primarySongKeyOf(video('a', ['cover', 'フォニイ', 'KING']), STOPLIST, same)).toBe(
      'フォニイ',
    );
  });

  it('returns null when nothing but stoplisted tags remain', () => {
    expect(primarySongKeyOf(video('a', ['cover', 'marine']), STOPLIST, same)).toBeNull();
  });

  it('agrees with the counts map — the key a card links to is the key it counts', () => {
    const v = video('a', ['cover', 'フォニイ']);
    const key = primarySongKeyOf(v, STOPLIST, same);
    const counts = countsOf([v], STOPLIST, same);
    expect(key).not.toBeNull();
    expect(counts.get(key as string)).toBe(1);
  });
});
