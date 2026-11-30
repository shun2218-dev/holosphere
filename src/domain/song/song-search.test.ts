import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { songKeyFromTag } from './song-key';
import { searchSongKeys, videosOfSongs } from './song-search';

const COUNTS = new Map([
  ['アイドル', 30],
  ['アイドル戦士', 2],
  ['王道アイドル', 9],
  ['可愛いアイドル', 12],
  ['iris-out', 40],
  ['踊', 1],
  ['踊り子', 5],
  ['フォニイ', 8],
]);
const search = (q: string | undefined, canonicalKey?: (key: string) => string) =>
  searchSongKeys(q, COUNTS, { limit: 10, canonicalKey });

describe('searchSongKeys', () => {
  it('orders exact, prefix, then partial matches, each by video count', () => {
    expect(search('アイドル')).toEqual([
      'アイドル',
      'アイドル戦士',
      '可愛いアイドル',
      '王道アイドル',
    ]);
  });

  it('ignores case, width and spacing', () => {
    expect(search('ＩＲＩＳ out')).toEqual(['iris-out']);
  });

  it('follows known alternative spellings', () => {
    expect(search('phony', (key) => (key === 'phony' ? 'フォニイ' : key))).toEqual(['フォニイ']);
  });

  it('treats hiragana and katakana alike, like the video search', () => {
    expect(search('ふぉにい')).toEqual(['フォニイ']);
  });

  it('returns the song a page would show, once, for leftover spellings', () => {
    const canonicalKey = (key: string) => (key === 'phony' ? 'フォニイ' : key);
    const counts = new Map([
      ['phony', 1],
      ['フォニイ', 8],
    ]);
    expect(searchSongKeys('phony', counts, { limit: 5, canonicalKey })).toEqual(['フォニイ']);
    // Its page would be empty, so it isn't offered.
    expect(searchSongKeys('phony', new Map([['phony', 1]]), { limit: 5, canonicalKey })).toEqual(
      [],
    );
  });

  it('needs the whole name for a single character', () => {
    expect(search('踊')).toEqual(['踊']);
    expect(search('ア')).toEqual([]);
  });

  it('returns nothing for an empty search, and respects the limit', () => {
    expect(search(undefined)).toEqual([]);
    expect(search('  ')).toEqual([]);
    expect(searchSongKeys('アイドル', COUNTS, { limit: 1 })).toEqual(['アイドル']);
  });
});

describe('videosOfSongs', () => {
  const same = (key: string) => key;
  const video = (id: string, ...songs: string[]) =>
    ({ id, tags: ['cover', ...songs] }) as MusicVideo;
  const all = [video('1', 'Idol'), video('2', 'Other'), video('3', 'Other', 'IDOL'), video('4')];

  it('keeps every video of the songs, medleys included, in order', () => {
    const found = videosOfSongs(all, new Set(['cover']), [songKeyFromTag('Idol')], same);
    expect(found.map((v) => v.id)).toEqual(['1', '3']);
  });

  it('keeps nothing without a song', () => {
    expect(videosOfSongs(all, new Set(['cover']), [], same)).toEqual([]);
  });
});
