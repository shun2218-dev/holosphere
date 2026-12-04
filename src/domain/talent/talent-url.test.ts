import { describe, expect, it } from 'vitest';

import {
  musicTalentPath,
  parseTalentSearchParams,
  talentHiddenFormParams,
  talentPath,
  talentPathBare,
  talentsHref,
} from './talent-url';

describe('talentPath', () => {
  it('builds a locale-prefixed talent detail path', () => {
    expect(talentPath('en', 'pekora')).toBe('/en/talents/pekora');
    expect(talentPath('ja', 'fubuki')).toBe('/ja/talents/fubuki');
  });

  it('URL-encodes the talent id', () => {
    expect(talentPath('en', 'a b/c')).toBe('/en/talents/a%20b%2Fc');
  });
});

describe('talentPathBare', () => {
  it('builds a locale-less path (the proxy negotiates the locale)', () => {
    expect(talentPathBare('pekora')).toBe('/talents/pekora');
  });

  it('URL-encodes the talent id', () => {
    expect(talentPathBare('a b')).toBe('/talents/a%20b');
  });
});

describe('parseTalentSearchParams', () => {
  it('parses the query and branch', () => {
    expect(parseTalentSearchParams({ q: ' peko ', branch: 'jp' })).toEqual({
      q: 'peko',
      branch: 'JP',
    });
  });

  it('drops an unknown branch and a blank query', () => {
    expect(parseTalentSearchParams({ q: '   ', branch: 'moon' })).toEqual({});
  });

  it('keeps the first value of a repeated param', () => {
    expect(parseTalentSearchParams({ branch: ['en', 'id'] })).toEqual({ branch: 'EN' });
  });

  it('reads a known group in any case, and drops an unknown one (#427)', () => {
    expect(parseTalentSearchParams({ group: 'AsobiMawariTai' })).toEqual({
      group: 'asobimawaritai',
    });
    expect(parseTalentSearchParams({ group: 'gen99' })).toEqual({});
    expect(parseTalentSearchParams({ group: ['en_myth', 'gen0'] })).toEqual({ group: 'en_myth' });
    // The group's page has no search or tabs, so they are dropped.
    expect(parseTalentSearchParams({ group: 'gen3', q: 'peko', branch: 'en' })).toEqual({
      group: 'gen3',
    });
  });

  it('is case-insensitive on the branch value', () => {
    expect(parseTalentSearchParams({ branch: 'EN' })).toEqual({ branch: 'EN' });
  });

  it('reads the old DEV_IS branch as JP, and never writes it back', () => {
    for (const branch of ['dev_is', 'DEV_IS']) {
      const filter = parseTalentSearchParams({ q: 'ao', branch });
      expect(filter).toEqual({ q: 'ao', branch: 'JP' });
      expect(talentsHref('en', filter)).toBe('/en/talents?q=ao&branch=jp');
    }
  });
});

describe('talentsHref', () => {
  it('serializes the default (empty) view to a bare path', () => {
    expect(talentsHref('en')).toBe('/en/talents');
    expect(talentsHref('en', {})).toBe('/en/talents');
  });

  it('writes a group as its generation id (#427)', () => {
    expect(talentsHref('ja', { group: 'asobimawaritai' })).toBe('/ja/talents?group=asobimawaritai');
  });

  it('round-trips through the parser', () => {
    const href = talentsHref('ja', { q: 'フブキ', branch: 'JP' });
    const query = Object.fromEntries(new URL(href, 'https://x.test').searchParams);
    expect(parseTalentSearchParams(query)).toEqual({ q: 'フブキ', branch: 'JP' });
  });

  it('omits an all-whitespace query', () => {
    expect(talentsHref('en', { q: '   ', branch: 'EN' })).toBe('/en/talents?branch=en');
  });
});

describe('talentHiddenFormParams', () => {
  it('carries the branch but not the query (the form owns `q`)', () => {
    expect(talentHiddenFormParams({ q: 'peko', branch: 'JP' })).toEqual([['branch', 'jp']]);
  });

  it('is empty for an unfiltered view', () => {
    expect(talentHiddenFormParams({})).toEqual([]);
  });
});

describe('musicTalentPath', () => {
  it('addresses the music sub-view of the talent, not a page inside /music', () => {
    expect(musicTalentPath('ja', 'pekora')).toBe('/ja/talents/pekora/music');
  });

  it('hangs off the talent path, so the two can never disagree', () => {
    expect(musicTalentPath('en', 'marine')).toBe(`${talentPath('en', 'marine')}/music`);
  });

  it('encodes an id with characters that are unsafe in a path segment', () => {
    expect(musicTalentPath('ja', 'a b')).toBe('/ja/talents/a%20b/music');
  });
});
