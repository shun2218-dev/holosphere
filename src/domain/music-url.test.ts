import { describe, expect, it } from 'vitest';
import {
  musicCatalogHref,
  musicFilterParams,
  musicHiddenFormParams,
  paginationItems,
  parseMusicSearchParams,
  parseSongHubSearchParams,
  songHubHref,
} from './music-url';
import type { MusicFilter } from './video/music';

describe('parseMusicSearchParams', () => {
  it('parses the empty record to the default view (page 1, no facets)', () => {
    expect(parseMusicSearchParams({})).toEqual({ filter: {}, page: 1 });
  });

  it('parses every supported dimension', () => {
    const { filter, page } = parseMusicSearchParams({
      q: 'フォニイ',
      type: 'cover',
      mode: 'collab',
      shorts: 'include',
      karaoke: '1',
      branch: 'dev_is',
      page: '3',
    });
    expect(filter).toEqual({
      q: 'フォニイ',
      type: 'cover',
      mode: 'collab',
      shorts: 'include',
      karaoke: true,
      branch: 'DEV_IS',
    });
    expect(page).toBe(3);
  });

  it('maps every branch param to its canonical id', () => {
    expect(parseMusicSearchParams({ branch: 'jp' }).filter.branch).toBe('JP');
    expect(parseMusicSearchParams({ branch: 'dev_is' }).filter.branch).toBe('DEV_IS');
    expect(parseMusicSearchParams({ branch: 'en' }).filter.branch).toBe('EN');
    expect(parseMusicSearchParams({ branch: 'id' }).filter.branch).toBe('ID');
  });

  it('drops unknown or malformed values instead of throwing', () => {
    const { filter, page } = parseMusicSearchParams({
      type: 'dance',
      mode: 'trio',
      shorts: 'exclude', // the default is expressed by absence, not by value
      karaoke: 'yes',
      branch: 'kr',
      page: 'abc',
    });
    expect(filter).toEqual({});
    expect(page).toBe(1);
  });

  it('treats empty/whitespace q as absent', () => {
    expect(parseMusicSearchParams({ q: '   ' }).filter.q).toBeUndefined();
  });

  it('keeps the first value of a repeated param', () => {
    const { filter } = parseMusicSearchParams({ type: ['original', 'cover'] });
    expect(filter.type).toBe('original');
  });

  it('normalizes sub-1 and fractional pages to 1', () => {
    expect(parseMusicSearchParams({ page: '0' }).page).toBe(1);
    expect(parseMusicSearchParams({ page: '-4' }).page).toBe(1);
    expect(parseMusicSearchParams({ page: '2.5' }).page).toBe(1);
  });
});

describe('musicCatalogHref', () => {
  it('serializes the default view to the bare path', () => {
    expect(musicCatalogHref('en')).toBe('/en/music');
    expect(musicCatalogHref('ja', {}, 1)).toBe('/ja/music');
  });

  it('serializes every non-default dimension in canonical order', () => {
    const filter: MusicFilter = {
      q: 'Stellar Stellar',
      type: 'original',
      mode: 'solo',
      shorts: 'only',
      karaoke: true,
      branch: 'DEV_IS',
    };
    expect(musicCatalogHref('en', filter, 2)).toBe(
      '/en/music?q=Stellar+Stellar&type=original&mode=solo&shorts=only&karaoke=1&branch=dev_is&page=2',
    );
  });

  it('omits page for facet links (the page-reset rule) and for page 1', () => {
    // A facet link never carries a page argument, so page 7 cannot survive a filter change.
    expect(musicCatalogHref('en', { type: 'cover' })).toBe('/en/music?type=cover');
    expect(musicCatalogHref('en', { type: 'cover' }, 1)).toBe('/en/music?type=cover');
  });

  it('percent-encodes the query text', () => {
    expect(musicCatalogHref('ja', { q: '歌' })).toBe('/ja/music?q=%E6%AD%8C');
  });

  it('round-trips through parseMusicSearchParams', () => {
    const filter: MusicFilter = { q: 'phony', type: 'cover', shorts: 'include', branch: 'EN' };
    const href = musicCatalogHref('en', filter, 4);
    const search = new URLSearchParams(href.split('?')[1]);
    const parsed = parseMusicSearchParams(Object.fromEntries(search.entries()));
    expect(parsed.filter).toEqual(filter);
    expect(parsed.page).toBe(4);
  });
});

describe('musicFilterParams / musicHiddenFormParams', () => {
  it('omits defaults entirely (shorts exclude, karaoke off, empty q)', () => {
    expect(musicFilterParams({ shorts: 'exclude', karaoke: false, q: '  ' })).toEqual([]);
  });

  it('hidden form params carry every dimension except q (and never page)', () => {
    const filter: MusicFilter = {
      q: 'phony',
      type: 'cover',
      mode: 'collab',
      shorts: 'include',
      karaoke: true,
      branch: 'JP',
    };
    expect(musicHiddenFormParams(filter)).toEqual([
      ['type', 'cover'],
      ['mode', 'collab'],
      ['shorts', 'include'],
      ['karaoke', '1'],
      ['branch', 'jp'],
    ]);
  });
});

describe('songHubHref', () => {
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

describe('parseSongHubSearchParams', () => {
  it('parses the empty record to the default view (chrono, extras hidden)', () => {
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

describe('paginationItems', () => {
  it('renders nothing for 0 pages and a single slot for 1 page', () => {
    expect(paginationItems(1, 0)).toEqual([]);
    expect(paginationItems(1, 1)).toEqual([1]);
  });

  it('lists every page when the range is short', () => {
    expect(paginationItems(2, 4)).toEqual([1, 2, 3, 4]);
  });

  it('windows around the current page with ellipses on both sides', () => {
    expect(paginationItems(5, 9)).toEqual([1, 'ellipsis', 4, 5, 6, 'ellipsis', 9]);
  });

  it('fills a single-page gap with the number instead of an ellipsis', () => {
    // 1 [2] 3 ... 9 — the gap between 3 and 1 is zero; between 3 and 9 elided.
    expect(paginationItems(2, 9)).toEqual([1, 2, 3, 'ellipsis', 9]);
    // Gap of exactly one page (e.g. 1 _2_ 3 4 5) is bridged, not elided.
    expect(paginationItems(4, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('clamps an out-of-range current page', () => {
    expect(paginationItems(99, 3)).toEqual([1, 2, 3]);
    expect(paginationItems(-2, 3)).toEqual([1, 2, 3]);
  });
});
