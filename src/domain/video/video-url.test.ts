import { describe, expect, it } from 'vitest';

import type { MusicFilter } from './music';

import {
  musicCatalogHref,
  musicFilterParams,
  musicHiddenFormParams,
  paginationItems,
  parseMusicSearchParams,
} from './video-url';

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
      branch: 'en',
      page: '3',
    });
    expect(filter).toEqual({
      q: 'フォニイ',
      types: ['cover'],
      modes: ['collab'],
      formats: ['video', 'shorts', 'karaoke'],
      branches: ['EN'],
    });
    expect(page).toBe(3);
  });

  it('maps every branch param to its canonical id', () => {
    expect(parseMusicSearchParams({ branch: 'jp' }).filter.branches).toEqual(['JP']);
    expect(parseMusicSearchParams({ branch: 'en' }).filter.branches).toEqual(['EN']);
    expect(parseMusicSearchParams({ branch: 'id' }).filter.branches).toEqual(['ID']);
  });

  it('reads the old DEV_IS branch as JP, and never writes it back', () => {
    for (const branch of ['dev_is', 'DEV_IS']) {
      const { filter } = parseMusicSearchParams({ branch });
      expect(filter.branches).toEqual(['JP']);
      expect(musicCatalogHref('en', filter)).toBe('/en/music?branch=jp');
    }
  });

  it('drops unknown or malformed values instead of throwing', () => {
    const { filter, page } = parseMusicSearchParams({
      type: 'dance',
      mode: 'trio',
      shorts: 'exclude', // the default is expressed by absence, not by value
      karaoke: 'yes',
      video: 'no',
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
    expect(filter.types).toEqual(['original']);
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
      types: ['original'],
      modes: ['solo'],
      formats: ['shorts', 'karaoke'],
      branches: ['JP', 'EN'],
    };
    expect(musicCatalogHref('en', filter, 2)).toBe(
      '/en/music?q=Stellar+Stellar&type=original&mode=solo&video=0&shorts=include&karaoke=1&branch=jp,en&page=2',
    );
  });

  it('omits page for facet links (the page-reset rule) and for page 1', () => {
    // A facet link never carries a page argument, so page 7 cannot survive a filter change.
    expect(musicCatalogHref('en', { types: ['cover'] })).toBe('/en/music?type=cover');
    expect(musicCatalogHref('en', { types: ['cover'] }, 1)).toBe('/en/music?type=cover');
  });

  it('writes a list in one order, however it was given', () => {
    const filter: MusicFilter = { types: ['original', 'cover'], branches: ['EN', 'JP'] };
    expect(musicCatalogHref('en', filter)).toBe('/en/music?type=cover,original&branch=jp,en');
  });

  it('percent-encodes the query text', () => {
    expect(musicCatalogHref('ja', { q: '歌' })).toBe('/ja/music?q=%E6%AD%8C');
  });

  it('round-trips through parseMusicSearchParams', () => {
    const filter: MusicFilter = {
      q: 'phony, or not',
      types: ['cover', 'original'],
      formats: ['video', 'shorts'],
      branches: ['EN', 'ID'],
    };
    const href = musicCatalogHref('en', filter, 4);
    const search = new URLSearchParams(href.split('?')[1]);
    const parsed = parseMusicSearchParams(Object.fromEntries(search.entries()));
    expect(parsed.filter).toEqual(filter);
    expect(parsed.page).toBe(4);
  });
});

describe('the formats in the URL (#708)', () => {
  const of = (query: string) =>
    parseMusicSearchParams(Object.fromEntries(new URLSearchParams(query))).filter.formats;

  it.each<[MusicFilter['formats'], string]>([
    [undefined, ''],
    [['video', 'shorts'], 'shorts=include'],
    [['video', 'karaoke'], 'karaoke=1'],
    [['video', 'shorts', 'karaoke'], 'shorts=include&karaoke=1'],
    [['shorts'], 'shorts=only'],
    [['karaoke'], 'video=0&karaoke=1'],
    [['shorts', 'karaoke'], 'video=0&shorts=include&karaoke=1'],
    [[], 'video=0'],
  ])('%j is %s, both ways', (formats, query) => {
    expect(musicCatalogHref('ja', { formats })).toBe(`/ja/music${query && `?${query}`}`);
    expect(of(query)).toEqual(formats);
  });

  it('reads other spellings as one of those', () => {
    expect(of('shorts=only&karaoke=1')).toEqual(['shorts']);
    expect(of('video=0&shorts=include')).toEqual(['shorts']);
    expect(of('video=1')).toBeUndefined();
  });

  it('keeps the known values of a list once, in one order', () => {
    const { filter } = parseMusicSearchParams({
      type: 'original,cover',
      mode: 'trio,solo',
      branch: 'id,JP,dev_is,kr,',
    });
    expect(filter).toEqual({
      types: ['cover', 'original'],
      modes: ['solo'],
      branches: ['JP', 'ID'],
    });
  });
});

describe('musicFilterParams / musicHiddenFormParams', () => {
  it('omits defaults entirely (regular videos only, empty lists, empty q)', () => {
    expect(musicFilterParams({ formats: ['video'], types: [], branches: [], q: '  ' })).toEqual([]);
  });

  it('hidden form params carry every dimension except q (and never page)', () => {
    const filter: MusicFilter = {
      q: 'phony',
      types: ['cover'],
      modes: ['collab'],
      formats: ['video', 'shorts', 'karaoke'],
      branches: ['JP'],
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

  it('has three pages at either end too, the same as one page further in', () => {
    expect(paginationItems(1, 100)).toEqual([1, 2, 3, 'ellipsis', 100]);
    expect(paginationItems(2, 100)).toEqual([1, 2, 3, 'ellipsis', 100]);
    expect(paginationItems(99, 100)).toEqual([1, 'ellipsis', 98, 99, 100]);
    expect(paginationItems(100, 100)).toEqual([1, 'ellipsis', 98, 99, 100]);
    expect(paginationItems(1, 2)).toEqual([1, 2]);
    expect(paginationItems(2, 2)).toEqual([1, 2]);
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
