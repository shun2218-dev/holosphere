import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  formatCount,
  formatCountUp,
  formatDuration,
  formatPeriod,
  formatRecentDate,
  splitCount,
} from './format';

describe('formatCount', () => {
  it('writes counts below 10,000 as whole numbers with separators', () => {
    expect(formatCount(0, 'ja')).toBe('0');
    expect(formatCount(999, 'ja')).toBe('999');
    expect(formatCount(9_999, 'ja')).toBe('9,999');
    expect(formatCount(9_999, 'en')).toBe('9,999');
    expect(formatCount(1_454.4, 'ja')).toBe('1,454');
    // Per-day averages have decimals: still cut, so not 「1万」.
    expect(formatCount(9_999.9, 'ja')).toBe('9,999');
  });

  it('uses 万 and 億 in Japanese, with separators', () => {
    expect(formatCount(10_000, 'ja')).toBe('1万');
    expect(formatCount(49_770_000, 'ja')).toBe('4,977万');
    expect(formatCount(999_000, 'ja')).toBe('99.9万');
    expect(formatCount(190_000_000, 'ja')).toBe('1.9億');
  });

  it('drops the decimal once the number before 万, K or M reaches 100', () => {
    expect(formatCount(48_708_000, 'ja')).toBe('4,870万');
    expect(formatCount(1_234_000, 'ja')).toBe('123万');
    expect(formatCount(123_456, 'en')).toBe('123K');
    expect(formatCount(188_660_000, 'en')).toBe('188M');
  });

  it('is cut off, never rounded up (#546)', () => {
    expect(formatCount(196_000_000, 'ja')).toBe('1.96億');
    expect(formatCount(188_660_000, 'ja')).toBe('1.88億');
    expect(formatCount(999_999, 'ja')).toBe('99.9万');
    expect(formatCount(99_999_999, 'ja')).toBe('9,999万');
    expect(formatCount(999_999, 'en')).toBe('999K');
    expect(formatCount(1_999_999, 'en')).toBe('1.9M');
    expect(formatCount(999_999_999, 'en')).toBe('999M');
    expect(formatCount(1_049_999_999, 'en')).toBe('1.04B');
  });

  it('has up to two decimals for 億 and B, without zeros at the end', () => {
    expect(formatCount(200_000_000, 'ja')).toBe('2億');
    expect(formatCount(200_999_999, 'ja')).toBe('2億');
    expect(formatCount(205_000_000, 'ja')).toBe('2.05億');
    expect(formatCount(1_234_567_890, 'ja')).toBe('12.34億');
    expect(formatCount(123_456_789_000, 'ja')).toBe('1,234.56億');
    expect(formatCount(2_000_000_000, 'en')).toBe('2B');
    expect(formatCount(1_234_567_890, 'en')).toBe('1.23B');
  });

  it('never slips by one from decimal arithmetic: every hundredth of 億 and B', () => {
    expect(formatCount(115_000_000, 'ja')).toBe('1.15億');
    for (let hundredths = 100; hundredths <= 12_000; hundredths += 1) {
      const text = `${Math.trunc(hundredths / 100)}.${`${hundredths % 100}`.padStart(2, '0')}`
        .replace(/0+$/, '')
        .replace(/\.$/, '');
      expect(formatCount(hundredths * 1_000_000, 'ja')).toBe(`${text}億`);
      expect(formatCount(hundredths * 10_000_000, 'en')).toBe(`${text}B`);
    }
  });

  it('cuts a negative count towards 0, and never writes -0', () => {
    expect(formatCount(-12_999, 'ja')).toBe('-1.2万');
    expect(formatCount(-196_000_000, 'ja')).toBe('-1.96億');
    expect(formatCount(-1_999_999, 'en')).toBe('-1.9M');
    expect(formatCount(-812, 'en')).toBe('-812');
    expect(formatCount(-0.4, 'ja')).toBe('0');
  });

  it('uses K and M in English', () => {
    expect(formatCount(10_000, 'en')).toBe('10K');
    expect(formatCount(49_770_000, 'en')).toBe('49.7M');
    expect(formatCount(190_000_000, 'en')).toBe('190M');
  });
});

describe('formatCountUp', () => {
  it('is rounded up, so it never says less is left than there is (#546)', () => {
    expect(formatCountUp(1, 'ja')).toBe('1');
    expect(formatCountUp(9_999, 'ja')).toBe('9,999');
    expect(formatCountUp(12_001, 'ja')).toBe('1.3万');
    expect(formatCountUp(11_340_001, 'ja')).toBe('1,135万');
    expect(formatCountUp(11_340_001, 'en')).toBe('11.4M');
  });

  it('leaves an exact number alone, and moves to the next unit when it gets there', () => {
    expect(formatCountUp(4_000_000, 'ja')).toBe('400万');
    expect(formatCountUp(6_600_000, 'en')).toBe('6.6M');
    expect(formatCountUp(999_999, 'ja')).toBe('100万');
    expect(formatCountUp(999_999, 'en')).toBe('1M');
    expect(formatCountUp(99_999_999, 'ja')).toBe('1億');
  });
});

describe('a count that is not a number', () => {
  // Saved JSON can lack a field (undefined) or hold null, which is how JSON writes NaN.
  const broken = [NaN, Infinity, -Infinity, undefined, null] as number[];

  it.each(broken)('writes %s as a dash, never NaN, ∞ or 0', (value) => {
    for (const locale of ['ja', 'en'] as const) {
      expect(formatCount(value, locale)).toBe('—');
      expect(formatCountUp(value, locale)).toBe('—');
      // The dash is the figure, not a unit set smaller than it.
      expect(splitCount(value, locale)).toEqual({ number: '—', suffix: '' });
    }
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0分', '0m'],
    [59, '59分', '59m'],
    [59.6, '1時間', '1h'],
    [60, '1時間', '1h'],
    [76, '1時間16分', '1h 16m'],
    [5999, '99時間59分', '99h 59m'],
    [6000, '100時間', '100h'],
    [192_629, '3,210時間', '3,210h'],
    // A branch's total airtime (#457), once shown as 「159815h 41m」.
    [9_588_941, '159,816時間', '159,816h'],
  ])('writes %d minutes as %s and %s', (minutes, ja, en) => {
    expect(formatDuration(minutes, 'ja')).toBe(ja);
    expect(formatDuration(minutes, 'en')).toBe(en);
  });

  it('writes a negative length as zero, never 「-1時間-5分」', () => {
    expect(formatDuration(-5, 'ja')).toBe('0分');
    expect(formatDuration(-65, 'en')).toBe('0m');
    expect(formatDuration(-0.4, 'ja')).toBe('0分');
  });
});

describe('formatPeriod', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('stays in UTC for a viewer west of it', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    const start = '2025-01-01T00:00:00.000Z';
    // Here, it's still the year before.
    expect(new Date(start).getFullYear()).toBe(2024);
    expect(formatPeriod(start, 'year', 'en')).toBe('2025');
    expect(formatPeriod(start, 'month', 'ja')).toBe('2025年1月');
    expect(formatPeriod(start, 'week', 'en')).toBe('Jan 1, 2025');
  });

  it.each([
    ['2025-01-01T00:00:00.000Z', 'year', '2025年', '2025'],
    ['2025-07-01T00:00:00.000Z', 'month', '2025年7月', 'July 2025'],
    ['2025-07-07T00:00:00.000Z', 'week', '2025年7月7日', 'Jul 7, 2025'],
  ] as const)('writes %s by %s as %s and %s', (start, granularity, ja, en) => {
    expect(formatPeriod(start, granularity, 'ja')).toBe(ja);
    expect(formatPeriod(start, granularity, 'en')).toBe(en);
  });
});

describe('formatRecentDate', () => {
  it('has the year only when it is not this year in Japan', () => {
    expect(formatRecentDate('2026-10-24T15:30:00Z', '2026-12-03', 'ja')).toBe('10月25日');
    expect(formatRecentDate('2026-10-24T15:30:00Z', '2026-12-03', 'en')).toBe('Oct 25');
    expect(formatRecentDate('2026-10-24T15:30:00Z', '2027-01-02', 'ja')).toBe('2026年10月25日');
    expect(formatRecentDate('2026-10-24T15:30:00Z', '2027-01-02', 'en')).toBe('Oct 25, 2026');
    // 1 January in Japan, still 31 December in UTC.
    expect(formatRecentDate('2026-12-31T16:00:00Z', '2027-01-02', 'ja')).toBe('1月1日');
  });

  it('leaves an unreadable time as it is', () => {
    expect(formatRecentDate('soon', '2027-01-02', 'ja')).toBe('soon');
  });
});
