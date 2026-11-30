import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { songKeyFromTag } from './song-key';
import { searchSongKeys, videoIdsOfSongs } from './song-search';
import { groupSongs } from './song-tags';

const same = (key: string) => key;
const group = (count: number, ...spellings: string[]) => ({
  videos: Array.from({ length: count }, () => ({}) as MusicVideo),
  spellings: new Set(spellings),
});
const GROUPS = new Map([
  ['アイドル', group(30, 'アイドル')],
  ['アイドル戦士', group(2, 'アイドル戦士')],
  ['王道アイドル', group(9, '王道アイドル')],
  ['可愛いアイドル', group(12, '可愛いアイドル')],
  ['iris-out', group(40, 'iris-out')],
  ['踊', group(1, '踊')],
  ['踊り子', group(5, '踊り子')],
  ['フォニイ', group(8, 'フォニイ')],
]);
const search = (q: string | undefined, canonicalKey = same) =>
  searchSongKeys(q, GROUPS, canonicalKey);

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

  it('finds a song once, by any spelling its videos use', () => {
    const groups = new Map([['フォニイ', group(8, 'phony', 'フォニイ')]]);
    for (const q of ['phony', 'phon', 'フォニイ']) {
      expect(searchSongKeys(q, groups, same)).toEqual(['フォニイ']);
    }
    expect(searchSongKeys('phony', new Map(), same)).toEqual([]);
  });

  it('needs the whole name for a single character', () => {
    expect(search('踊')).toEqual(['踊']);
    expect(search('ア')).toEqual([]);
  });

  it('returns nothing for an empty search', () => {
    expect(search(undefined)).toEqual([]);
    expect(search('  ')).toEqual([]);
  });
});

describe('videoIdsOfSongs', () => {
  const video = (id: string, ...songs: string[]) =>
    ({ id, hostId: 'a', participantIds: ['a'], tags: ['cover', ...songs] }) as MusicVideo;
  const all = [video('1', 'Idol'), video('2', 'Other'), video('3', 'Other', 'IDOL'), video('4')];
  const groups = groupSongs(all, new Set(['cover']), same);

  it('gives every video of the songs, medleys included', () => {
    expect([...videoIdsOfSongs(groups, [songKeyFromTag('Idol')])]).toEqual(['1', '3']);
  });

  it('gives nothing without a song', () => {
    expect(videoIdsOfSongs(groups, []).size).toBe(0);
  });
});
