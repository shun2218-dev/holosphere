import { describe, expect, it } from 'vitest';

import ja from '@/i18n/dictionaries/ja.json';

import {
  formatHours,
  formatViewsGained,
  formatWholeCount,
  recentViewGain,
  TALENT_SECTIONS,
  talentTocItems,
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

describe('recentViewGain', () => {
  it('uses the real span of the series, not always 90 days', () => {
    expect(recentViewGain({ hasData: true, viewsGained: 12_000, spanDays: 41 })).toEqual({
      views: 12_000,
      days: 41,
    });
  });

  it('shows a drop as 0', () => {
    expect(recentViewGain({ hasData: true, viewsGained: -300, spanDays: 90 })).toEqual({
      views: 0,
      days: 90,
    });
  });

  it('has no number without a series', () => {
    expect(recentViewGain({ hasData: false, viewsGained: null, spanDays: 0 })).toEqual({
      views: null,
      days: 90,
    });
  });
});

describe('formatViewsGained', () => {
  it('splits the figure from its unit, with a sign', () => {
    expect(formatViewsGained(49_770_000, 'ja')).toEqual({ value: '+4,977', unit: '万' });
    expect(formatViewsGained(49_770_000, 'en')).toEqual({ value: '+49.8', unit: 'M' });
    expect(formatViewsGained(1_900_000_000, 'ja')).toEqual({ value: '+19', unit: '億' });
  });

  it('has no unit below ten thousand in Japanese', () => {
    expect(formatViewsGained(812, 'ja')).toEqual({ value: '+812', unit: '' });
  });

  it('has no sign for zero, and a minus for a loss', () => {
    expect(formatViewsGained(0, 'ja')).toEqual({ value: '0', unit: '' });
    expect(formatViewsGained(-25_000, 'ja').value).toBe('-2.5');
  });

  it('is a dash when unknown', () => {
    expect(formatViewsGained(null, 'en')).toEqual({ value: '—', unit: '' });
  });
});

describe('formatWholeCount / formatHours', () => {
  it('groups digits and rounds minutes to hours', () => {
    expect(formatWholeCount(2244, 'ja')).toBe('2,244');
    expect(formatHours(79_440, 'ja')).toBe('1,324');
    expect(formatHours(29, 'en')).toBe('0');
  });
});
