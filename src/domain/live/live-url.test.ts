import { describe, expect, it } from 'vitest';

import type { Live, LiveSetlist } from './live';
import { livePath, livesPath, parseLiveChoice, parseSetlistChoice } from './live-url';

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
    { key: 'day1', name: null, songs: [] },
    { key: 'day2', name: null, songs: [] },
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
    expect(parseLiveChoice({ kind: 'solo', talent: 'towa' }, [live])).toEqual({
      kind: 'solo',
      talentId: 'towa',
      view: 'list',
      year: null,
    });
  });

  it('ignores a kind or a talent it does not have, and keeps the first of a repeated one', () => {
    expect(parseLiveChoice({ kind: 'party', talent: 'nobody' }, [live])).toEqual({
      kind: null,
      talentId: null,
      view: 'list',
      year: null,
    });
    expect(parseLiveChoice({ kind: ['fes', 'solo'] }, [live]).kind).toBe('fes');
  });
});

describe('the calendar', () => {
  it('keeps its view and year in the URL', () => {
    expect(livesPath('ja', { kind: 'solo', view: 'calendar', year: 2026 })).toBe(
      '/ja/lives?kind=solo&view=calendar&year=2026',
    );
    expect(livesPath('ja', { view: 'calendar', year: null })).toBe('/ja/lives?view=calendar');
    // The list has every year.
    expect(livesPath('ja', { view: 'list', year: 2026 })).toBe('/ja/lives');
    expect(parseLiveChoice({ view: 'calendar', year: '2026' }, [])).toMatchObject({
      view: 'calendar',
      year: 2026,
    });
  });

  it('ignores a view or a year it cannot read', () => {
    expect(parseLiveChoice({ view: 'week', year: '2026' }, [])).toMatchObject({
      view: 'list',
      year: null,
    });
    for (const year of ['26', '0099', '-2026', '2026.5', 'x', '']) {
      expect(parseLiveChoice({ view: 'calendar', year }, []).year).toBeNull();
    }
  });
});

describe('one live', () => {
  it('names the show in the URL, and reads back what it writes', () => {
    expect(livePath('ja', 'a')).toBe('/ja/lives/a');
    expect(livePath('ja', 'a', { talentId: 'watame', showKey: 'day1' })).toBe(
      '/ja/lives/a?talent=watame&show=day1',
    );
    expect(parseSetlistChoice({ talent: 'watame', show: 'day2' }, live, setlist)).toEqual({
      talentId: 'watame',
      showKey: 'day2',
    });
  });

  it('ignores someone who was not there and a show that did not happen', () => {
    for (const show of ['0', '3', '-1', '1.5', 'x', '', 'constructor']) {
      expect(
        parseSetlistChoice({ talent: 'pekora', show }, live, setlist, ['day1', 'day2']),
      ).toEqual({
        talentId: null,
        showKey: null,
      });
    }
    expect(parseSetlistChoice({ show: '1' }, live, undefined, ['day1']).showKey).toBeNull();
  });

  it('opens the same show from old and new links after one is added before it (#596)', () => {
    const released = ['day1', 'day2'];
    const [day1, day2] = setlist.shows;
    const added = { ...setlist, shows: [day1, { ...day1, key: 'extra' }, day2] };
    const chosen = (show: string) => parseSetlistChoice({ show }, live, added, released).showKey;
    expect(chosen('2')).toBe('day2');
    expect(chosen('day2')).toBe('day2');
    expect(chosen('extra')).toBe('extra');
    // It never had a number, so no number opens it.
    expect(chosen('3')).toBeNull();
  });
});
