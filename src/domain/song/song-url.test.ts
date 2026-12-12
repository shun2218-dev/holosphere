import { describe, expect, it } from 'vitest';

import { parseSongHubSearchParams, songHubHref } from './song-url';

describe('songHubHref', () => {
  it('writes a % in the key as ~25, never as an encoded %25 (#352)', () => {
    expect(songHubHref('ja', '100%-love', { sort: 'views' })).toBe(
      '/ja/music/songs/100~25-love?sort=views',
    );
  });

  it('locale-prefixes and percent-encodes the song key', () => {
    expect(songHubHref('ja', 'フォニイ')).toBe(
      '/ja/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4',
    );
    expect(songHubHref('en', 'stellar-stellar')).toBe('/en/music/songs/stellar-stellar');
  });

  it('serializes the default view to the bare path (defaults are absent)', () => {
    expect(songHubHref('en', 'stellar-stellar', { sort: 'chrono' })).toBe(
      '/en/music/songs/stellar-stellar',
    );
    expect(songHubHref('en', 'stellar-stellar', {})).toBe('/en/music/songs/stellar-stellar');
  });

  it('appends the views sort and the shorts/karaoke toggles', () => {
    expect(songHubHref('en', 'stellar-stellar', { sort: 'views' })).toBe(
      '/en/music/songs/stellar-stellar?sort=views',
    );
    expect(
      songHubHref('en', 'stellar-stellar', { sort: 'views', shorts: 'include', karaoke: true }),
    ).toBe('/en/music/songs/stellar-stellar?sort=views&shorts=include&karaoke=1');
    expect(songHubHref('en', 'stellar-stellar', { shorts: 'only' })).toBe(
      '/en/music/songs/stellar-stellar?shorts=only',
    );
  });
});

describe('kind and all', () => {
  it('round-trips both, and drops values it does not know', () => {
    const view = { sort: 'chrono', kind: 'dance', all: true } as const;
    expect(songHubHref('ja', 'a', view)).toBe('/ja/music/songs/a?kind=dance&all=1');
    expect(parseSongHubSearchParams({ kind: 'dance', all: '1' })).toEqual(view);
    expect(parseSongHubSearchParams({ kind: 'toString', all: 'yes' })).toEqual({ sort: 'chrono' });
  });
});

describe('parseSongHubSearchParams', () => {
  it('parses the empty record to the default view (chrono, every video)', () => {
    expect(parseSongHubSearchParams({})).toEqual({ sort: 'chrono' });
  });

  it('parses every supported dimension', () => {
    expect(parseSongHubSearchParams({ sort: 'views', shorts: 'include', karaoke: '1' })).toEqual({
      sort: 'views',
      shorts: 'include',
      karaoke: true,
    });
    expect(parseSongHubSearchParams({ shorts: 'only' })).toEqual({
      sort: 'chrono',
      shorts: 'only',
    });
  });

  it('drops unknown or malformed values instead of throwing', () => {
    expect(
      parseSongHubSearchParams({ sort: 'popular', shorts: 'exclude', karaoke: 'yes' }),
    ).toEqual({ sort: 'chrono' });
  });

  it('keeps the first value of a repeated param', () => {
    expect(parseSongHubSearchParams({ sort: ['views', 'chrono'] }).sort).toBe('views');
  });

  it('round-trips through songHubHref', () => {
    const view = parseSongHubSearchParams({ sort: 'views', karaoke: '1' });
    expect(songHubHref('ja', 'フォニイ', view)).toBe(
      '/ja/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4?sort=views&karaoke=1',
    );
    expect(parseSongHubSearchParams({ sort: 'views', karaoke: '1' })).toEqual(view);
  });
});
