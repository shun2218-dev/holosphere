import { describe, expect, it } from 'vitest';

import ja from '@/i18n/dictionaries/ja.json';

import {
  formatHours,
  formatWholeCount,
  isNewcomer,
  songsEntry,
  TALENT_SECTIONS,
  talentTocItems,
  viewGainStat,
} from './talent-frame';

describe('talentTocItems', () => {
  const labels = ja.talent.frame.toc;

  it('lists every section in page order when all have content', () => {
    const all = Object.fromEntries(TALENT_SECTIONS.map((id) => [id, true]));
    expect(talentTocItems(all, labels).map((item) => item.label)).toEqual([
      '歌',
      '再生数',
      '盛り上がった動画',
      '最近の動画',
      '配信の傾向',
      'ゲーム',
      'コラボ',
    ]);
  });

  it('leaves out sections without content, and keeps page order', () => {
    expect(talentTocItems({ collab: true, songs: false, views: true }, labels)).toEqual([
      { id: 'views', label: '再生数' },
      { id: 'collab', label: 'コラボ' },
    ]);
  });

  it('is empty when nothing has content', () => {
    expect(talentTocItems({}, labels)).toEqual([]);
  });
});

describe('viewGainStat', () => {
  it('splits the figure from its unit, with a sign, and keeps the real span', () => {
    expect(viewGainStat({ total: 49_770_000, days: 90 }, 'ja')).toEqual({
      value: '+4,977',
      unit: '万',
      days: 90,
    });
    expect(viewGainStat({ total: 49_770_000, days: 41 }, 'en')).toEqual({
      value: '+49.8',
      unit: 'M',
      days: 41,
    });
    expect(viewGainStat({ total: 1_900_000_000, days: 90 }, 'ja')).toMatchObject({
      value: '+19',
      unit: '億',
    });
  });

  it('has no unit below ten thousand', () => {
    expect(viewGainStat({ total: 812, days: 3 }, 'ja')).toMatchObject({ value: '+812', unit: '' });
  });

  it('has no sign for zero', () => {
    expect(viewGainStat({ total: 0, days: 90 }, 'ja')).toMatchObject({ value: '0', unit: '' });
  });

  it('is a dash over the 90-day window without a series', () => {
    expect(viewGainStat(null, 'en')).toEqual({ value: '—', unit: '', days: 90 });
  });
});

describe('formatWholeCount / formatHours', () => {
  it('groups digits and rounds minutes to hours', () => {
    expect(formatWholeCount(2244, 'ja')).toBe('2,244');
    expect(formatHours(79_440, 'ja')).toBe('1,324');
    expect(formatHours(29, 'en')).toBe('0');
  });
});

describe('songsEntry (#427)', () => {
  it('opens their music page when there is a song, at the view that lists it', () => {
    expect(songsEntry({}, 2)).toEqual({ kind: 'songs', filter: {} });
    expect(songsEntry({ karaoke: true }, 0)).toEqual({ kind: 'songs', filter: { karaoke: true } });
    expect(songsEntry({ shorts: 'include', karaoke: true }, 0)).toEqual({
      kind: 'songs',
      filter: { shorts: 'include', karaoke: true },
    });
  });

  it('says Shorts when their only songs are Shorts, even with karaoke streams', () => {
    expect(songsEntry({ shorts: 'include' }, 3)).toEqual({
      kind: 'shorts',
      filter: { shorts: 'include' },
    });
  });

  it('counts the karaoke streams when there is no song', () => {
    expect(songsEntry(null, 2)).toEqual({ kind: 'karaoke', count: 2 });
  });

  it('is null with nothing sung', () => {
    expect(songsEntry(null, 0)).toBeNull();
  });
});

describe('isNewcomer (#427)', () => {
  it('is true from the debut day to a year after it', () => {
    expect(isNewcomer('2026-09-24', '2026-09-24')).toBe(true);
    expect(isNewcomer('2026-09-24', '2026-12-04')).toBe(true);
    expect(isNewcomer('2026-09-24', '2027-09-24')).toBe(true);
  });

  it('is false after a year, before the debut and for a bad date', () => {
    expect(isNewcomer('2026-09-24', '2027-09-25')).toBe(false);
    expect(isNewcomer('2026-09-24', '2026-09-23')).toBe(false);
    expect(isNewcomer('', '2026-12-04')).toBe(false);
  });
});
