import { describe, expect, it } from 'vitest';

import { songKeyFromTag, songKeySegment, tagFromSongKey } from './song-key';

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

describe('songKeySegment (#352)', () => {
  it.each([
    '100%-love',
    '50%25',
    '50%2f50',
    '~',
    '~25',
    '~7e',
    'a~%',
    '~~25',
    '.',
    '..',
    '...',
    '~2e',
    'a/b&c#d?e',
    'ビビデバ',
  ])('reads %s back from its URL, decoded or not', (key) => {
    const path = `/ja/music/songs/${songKeySegment(key)}`;
    const url = new URL(path, 'https://example.com');
    expect(url.pathname).toBe(path);
    expect(url.pathname.split('/')).toHaveLength(5);
    expect(url.search + url.hash).toBe('');
    const segment = url.pathname.split('/')[4];
    // No encoded `%`: Next answers `%25` with a 500 before the page runs.
    expect(segment).not.toMatch(/%25/);
    expect(tagFromSongKey(segment)).toBe(key);
    // Next may already have decoded it.
    expect(tagFromSongKey(decodeURIComponent(segment))).toBe(key);
  });

  it('writes a % as ~25', () => {
    expect(songKeySegment(songKeyFromTag('100% Love'))).toBe('100~25-love');
  });

  it('keeps the URL of every key that had a working one', () => {
    for (const key of ['ビビデバ', 'stellar-stellar', 'a/b&c#d?e', 'ハッピー~', '~a~b~', '...']) {
      expect(songKeySegment(key)).toBe(encodeURIComponent(key));
    }
  });

  // A key is lower-case, so `~7e` and `~2e` never read as escapes: only `~25` does.
  it('escapes a ~ only where it would read as an escape', () => {
    expect(songKeySegment('~25')).toBe('~7E25');
    expect(songKeySegment('~7e')).toBe('~7e');
    expect(songKeySegment('~2e')).toBe('~2e');
    expect(songKeySegment('.')).toBe('~2E');
    expect(songKeySegment('..')).toBe('~2E~2E');
  });
});
