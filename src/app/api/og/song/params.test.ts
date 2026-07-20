import { describe, expect, it } from 'vitest';

import { parseSongOgParams, songOgSubtitle } from './params';

const parse = (query: string) => parseSongOgParams(new URLSearchParams(query));

describe('parseSongOgParams', () => {
  it('reads title, counts, and lang', () => {
    expect(parse('title=フォニイ&covers=12&talents=8&lang=ja')).toEqual({
      title: 'フォニイ',
      covers: 12,
      talents: 8,
      lang: 'ja',
    });
  });

  it('accepts a `name` alias for the title', () => {
    expect(parse('name=Stellar Stellar').title).toBe('Stellar Stellar');
  });

  it('falls back to a neutral title when none is given', () => {
    expect(parse('covers=3').title).toBe('Song');
  });

  it('clamps an over-long title with an ellipsis', () => {
    const long = 'x'.repeat(200);
    const { title } = parse(`title=${long}`);
    expect(title.length).toBe(80);
    expect(title.endsWith('…')).toBe(true);
  });

  it('drops invalid or negative counts to null', () => {
    expect(parse('covers=abc&talents=-4')).toMatchObject({ covers: null, talents: null });
    expect(parse('').covers).toBeNull();
  });

  it('floors fractional counts and caps absurd ones', () => {
    expect(parse('covers=3.9').covers).toBe(3);
    expect(parse('covers=9999999').covers).toBe(99_999);
  });

  it('treats any non-ja lang as English', () => {
    expect(parse('lang=fr').lang).toBe('en');
    expect(parse('').lang).toBe('en');
    expect(parse('lang=ja').lang).toBe('ja');
  });
});

describe('songOgSubtitle', () => {
  it('composes English singular/plural', () => {
    expect(songOgSubtitle({ covers: 1, talents: 1, lang: 'en' })).toBe('1 cover · 1 singer');
    expect(songOgSubtitle({ covers: 12, talents: 8, lang: 'en' })).toBe('12 covers · 8 singers');
  });

  it('composes Japanese counters', () => {
    expect(songOgSubtitle({ covers: 12, talents: 8, lang: 'ja' })).toBe('カバー12本 · 8名');
  });

  it('omits a missing count and returns "" when both are absent', () => {
    expect(songOgSubtitle({ covers: 5, talents: null, lang: 'en' })).toBe('5 covers');
    expect(songOgSubtitle({ covers: null, talents: 3, lang: 'en' })).toBe('3 singers');
    expect(songOgSubtitle({ covers: null, talents: null, lang: 'en' })).toBe('');
  });
});
