import { describe, expect, it } from 'vitest';

import { parseSongOgParams, songOgSubtitle } from './params';

const parse = (query: string) => parseSongOgParams(new URLSearchParams(query));

describe('parseSongOgParams', () => {
  it('reads title, counts, and lang', () => {
    expect(parse('title=フォニイ&videos=12&talents=8&lang=ja')).toEqual({
      title: 'フォニイ',
      videos: 12,
      talents: 8,
      lang: 'ja',
    });
  });

  it('accepts a `name` alias for the title', () => {
    expect(parse('name=Stellar Stellar').title).toBe('Stellar Stellar');
  });

  it('falls back to a neutral title when none is given', () => {
    expect(parse('videos=3').title).toBe('Song');
  });

  it('clamps an over-long title with an ellipsis', () => {
    const long = 'x'.repeat(200);
    const { title } = parse(`title=${long}`);
    expect(title.length).toBe(80);
    expect(title.endsWith('…')).toBe(true);
  });

  it('drops invalid or negative counts to null', () => {
    expect(parse('videos=abc&talents=-4')).toMatchObject({ videos: null, talents: null });
    expect(parse('').videos).toBeNull();
  });

  it('floors fractional counts and caps absurd ones', () => {
    expect(parse('videos=3.9').videos).toBe(3);
    expect(parse('videos=9999999').videos).toBe(99_999);
  });

  it('treats any non-ja lang as English', () => {
    expect(parse('lang=fr').lang).toBe('en');
    expect(parse('').lang).toBe('en');
    expect(parse('lang=ja').lang).toBe('ja');
  });
});

describe('songOgSubtitle', () => {
  it('composes English singular/plural', () => {
    expect(songOgSubtitle({ videos: 1, talents: 1, lang: 'en' })).toBe('1 video · 1 talent');
    expect(songOgSubtitle({ videos: 12, talents: 8, lang: 'en' })).toBe('12 videos · 8 talents');
  });

  it('composes Japanese counters', () => {
    expect(songOgSubtitle({ videos: 12, talents: 8, lang: 'ja' })).toBe('動画12本 · 8人');
  });

  it('omits a missing count and returns "" when both are absent', () => {
    expect(songOgSubtitle({ videos: 5, talents: null, lang: 'en' })).toBe('5 videos');
    expect(songOgSubtitle({ videos: null, talents: 3, lang: 'en' })).toBe('3 talents');
    expect(songOgSubtitle({ videos: null, talents: null, lang: 'en' })).toBe('');
  });
});
