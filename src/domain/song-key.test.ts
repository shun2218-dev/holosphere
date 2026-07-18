import { describe, expect, it } from 'vitest';

import { matchesSongKey, songKeyFromTag, tagFromSongKey } from './song-key';

describe('songKeyFromTag', () => {
  it('lower-cases and NFKC-folds width variants', () => {
    expect(songKeyFromTag('KING')).toBe('king');
    expect(songKeyFromTag('ＫＩＮＧ')).toBe('king');
  });

  it('folds whitespace (incl. full-width) and hyphen runs to one hyphen', () => {
    expect(songKeyFromTag('Stellar Stellar')).toBe('stellar-stellar');
    expect(songKeyFromTag('Stellar　 Stellar')).toBe('stellar-stellar');
    expect(songKeyFromTag('king - cover')).toBe('king-cover');
  });

  it('keeps Japanese text intact', () => {
    expect(songKeyFromTag('ビビデバ')).toBe('ビビデバ');
    expect(songKeyFromTag('美少女無罪♡パイレーツ')).toBe('美少女無罪♡パイレーツ');
  });

  it('trims leading/trailing separators and empties degenerate input', () => {
    expect(songKeyFromTag(' - KING - ')).toBe('king');
    expect(songKeyFromTag('   ')).toBe('');
    expect(songKeyFromTag('---')).toBe('');
  });
});

describe('URL round-trip (risk R10 — scheme is pinned)', () => {
  const tags = [
    'ビビデバ',
    'フォニイ',
    'Stellar Stellar',
    'KING',
    '美少女無罪♡パイレーツ',
    "I'm Your Treasure Box",
    'A/B&C#D%E?F',
    '🎤マイク音頭🎤',
  ];

  it.each(tags)('%s survives encode → decode → canonicalize', (tag) => {
    const key = songKeyFromTag(tag);
    const urlSegment = encodeURIComponent(key);
    expect(tagFromSongKey(urlSegment)).toBe(key);
  });

  it('also accepts an already-decoded segment', () => {
    expect(tagFromSongKey('ビビデバ')).toBe('ビビデバ');
  });
});

describe('tagFromSongKey', () => {
  it('returns null for malformed percent-encoding', () => {
    expect(tagFromSongKey('%E0%A4%A')).toBeNull();
    expect(tagFromSongKey('%ZZ')).toBeNull();
  });

  it('returns null for segments that canonicalize to nothing', () => {
    expect(tagFromSongKey('---')).toBeNull();
    expect(tagFromSongKey('%20%20')).toBeNull();
  });
});

describe('matchesSongKey', () => {
  it('matches spelling variants of the same song to one key', () => {
    const key = songKeyFromTag('Stellar Stellar');
    expect(matchesSongKey('STELLAR　STELLAR', key)).toBe(true);
    expect(matchesSongKey('stellar stellar', key)).toBe(true);
    expect(matchesSongKey('フォニイ', key)).toBe(false);
  });
});
