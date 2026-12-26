import { describe, expect, it } from 'vitest';

import type { Live, LiveSetlist } from './live';
import { livePath, livesPath, parseLiveFilter, parseSetlistChoice } from './live-url';

const live: Live = {
  slug: 'a',
  title: 'A',
  kind: 'group',
  startDate: '2025-01-01',
  endDate: '2025-01-01',
  venue: null,
  performers: ['watame', { name: { ja: '外の人', en: 'Someone' } }],
  guests: ['towa'],
  siteUrl: null,
  sources: [],
  reviewedOn: '2026-12-27',
};
const setlist: LiveSetlist = {
  status: 'full',
  shows: [
    { name: null, songs: [] },
    { name: null, songs: [] },
  ],
  sources: [],
};

describe('the list', () => {
  it('has a bare path when nothing is chosen, and reads back what it writes', () => {
    expect(livesPath('ja')).toBe('/ja/lives');
    expect(livesPath('ja', { kind: null, talentId: null })).toBe('/ja/lives');
    expect(livesPath('en', { kind: 'solo', talentId: 'watame' })).toBe(
      '/en/lives?kind=solo&talent=watame',
    );
    expect(parseLiveFilter({ kind: 'solo', talent: 'towa' }, [live])).toEqual({
      kind: 'solo',
      talentId: 'towa',
    });
  });

  it('ignores a kind or a talent it does not have, and keeps the first of a repeated one', () => {
    expect(parseLiveFilter({ kind: 'party', talent: 'nobody' }, [live])).toEqual({
      kind: null,
      talentId: null,
    });
    expect(parseLiveFilter({ kind: ['fes', 'solo'] }, [live]).kind).toBe('fes');
  });
});

describe('one live', () => {
  it('counts shows from 1 in the URL', () => {
    expect(livePath('ja', 'a')).toBe('/ja/lives/a');
    expect(livePath('ja', 'a', { talentId: 'watame', showIndex: 0 })).toBe(
      '/ja/lives/a?talent=watame&show=1',
    );
    expect(parseSetlistChoice({ talent: 'watame', show: '2' }, live, setlist)).toEqual({
      talentId: 'watame',
      showIndex: 1,
    });
  });

  it('ignores someone who was not there and a show that did not happen', () => {
    for (const show of ['0', '3', '-1', '1.5', 'x', '']) {
      expect(parseSetlistChoice({ talent: 'pekora', show }, live, setlist)).toEqual({
        talentId: null,
        showIndex: null,
      });
    }
    expect(parseSetlistChoice({ show: '1' }, live, undefined).showIndex).toBeNull();
  });
});
