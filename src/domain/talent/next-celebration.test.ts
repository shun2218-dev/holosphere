import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import type { Talent } from '../types';
import { formatNextCelebration, japanToday, nextCelebration } from './next-celebration';

const talent = (debutDate: string, birthday: string | null): Talent => ({
  id: 't',
  name: 't',
  generation: 'gen0',
  debutDate,
  birthday,
  color: '#ffffff',
});

describe('japanToday', () => {
  it('is already the next day in Japan from 15:00 UTC (#309)', () => {
    expect(japanToday(new Date('2026-12-02T14:59:59Z'))).toBe('2026-12-02');
    expect(japanToday(new Date('2026-12-02T15:00:00Z'))).toBe('2026-12-03');
  });

  it('turns the year at midnight in Japan', () => {
    expect(japanToday(new Date('2026-12-31T15:30:00Z'))).toBe('2027-01-01');
  });
});

describe('nextCelebration', () => {
  it('merges a birthday and an anniversary on the same day', () => {
    // 星街すいせい: both on 22 March.
    expect(nextCelebration(talent('2018-03-22', '03-22'), '2026-12-02')).toEqual({
      date: '2027-03-22',
      daysUntil: 110,
      birthday: true,
      anniversary: 9,
    });
  });

  it('picks the sooner of the two', () => {
    expect(nextCelebration(talent('2018-08-01', '03-05'), '2026-07-20')).toEqual({
      date: '2026-08-01',
      daysUntil: 12,
      birthday: false,
      anniversary: 8,
    });
  });

  it('counts today as 0 days', () => {
    expect(nextCelebration(talent('2020-01-01', '12-03'), '2026-12-03')).toMatchObject({
      daysUntil: 0,
      birthday: true,
      anniversary: null,
    });
  });

  it('has no anniversary before the first year is over, only the birthday', () => {
    expect(nextCelebration(talent('2026-09-24', '06-13'), '2026-12-03')).toEqual({
      date: '2027-06-13',
      daysUntil: 192,
      birthday: true,
      anniversary: null,
    });
  });

  it('gives the first anniversary when there is no birthday', () => {
    expect(nextCelebration(talent('2026-09-24', null), '2026-12-03')).toEqual({
      date: '2027-09-24',
      daysUntil: 295,
      birthday: false,
      anniversary: 1,
    });
  });

  it('gives a 29 February birthday the day it is counted on: 1 March outside leap years', () => {
    // ハコス・ベールズ's birthday is 29 February; 2027 isn't a leap year.
    const next = nextCelebration(talent('2021-08-23', '02-29'), '2026-12-03');
    expect(next).toEqual({ date: '2027-03-01', daysUntil: 88, birthday: true, anniversary: null });
    expect(next && formatNextCelebration(next, ja.talent.frame.celebration, 'ja')).toBe(
      '次のお祝い　誕生日、3月1日（あと88日）',
    );
  });

  it('keeps 29 February in a leap year', () => {
    expect(nextCelebration(talent('2021-08-23', '02-29'), '2027-12-03')).toMatchObject({
      date: '2028-02-29',
      daysUntil: 88,
    });
  });

  it('is null for a talent who debuted today, with no birthday on file', () => {
    expect(nextCelebration(talent('2026-12-03', null), '2026-12-03')).toBeNull();
  });
});

describe('formatNextCelebration', () => {
  const ja_ = ja.talent.frame.celebration;
  const en_ = en.talent.frame.celebration;

  it('writes both, as in the design', () => {
    const next = { date: '2027-03-22', daysUntil: 110, birthday: true, anniversary: 9 };
    expect(formatNextCelebration(next, ja_, 'ja')).toBe(
      '次のお祝い　誕生日とデビュー9周年、3月22日（あと110日）',
    );
    expect(formatNextCelebration(next, en_, 'en')).toBe(
      'Next celebration: birthday and 9th debut anniversary, March 22 in Japan (in 110 days)',
    );
  });

  it('uses English ordinals', () => {
    const at = (anniversary: number) =>
      formatNextCelebration(
        { date: '2027-06-01', daysUntil: 5, birthday: false, anniversary },
        en_,
        'en',
      );
    expect(at(1)).toContain('1st debut anniversary');
    expect(at(2)).toContain('2nd');
    expect(at(3)).toContain('3rd');
    expect(at(11)).toContain('11th');
    expect(at(22)).toContain('22nd');
  });

  it('says today and tomorrow in words', () => {
    const on = (daysUntil: number) => ({
      date: '2028-02-29',
      daysUntil,
      birthday: true,
      anniversary: null,
    });
    expect(formatNextCelebration(on(0), ja_, 'ja')).toBe('次のお祝い　誕生日、2月29日（今日）');
    expect(formatNextCelebration(on(1), en_, 'en')).toBe(
      'Next celebration: birthday, February 29 in Japan (tomorrow)',
    );
  });
});
