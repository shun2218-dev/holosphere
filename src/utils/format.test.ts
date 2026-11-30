import { afterEach, describe, expect, it, vi } from 'vitest';

import { formatDuration, formatMinutes, formatPeriod } from './format';

describe('formatMinutes', () => {
  it('renders sub-hour durations as minutes', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(45)).toBe('45m');
  });

  it('renders whole hours without a minutes part', () => {
    expect(formatMinutes(60)).toBe('1h');
    expect(formatMinutes(120)).toBe('2h');
  });

  it('renders hours and minutes together', () => {
    expect(formatMinutes(90)).toBe('1h 30m');
    expect(formatMinutes(125)).toBe('2h 5m');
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
  ])('writes %d minutes as %s and %s', (minutes, ja, en) => {
    expect(formatDuration(minutes, 'ja')).toBe(ja);
    expect(formatDuration(minutes, 'en')).toBe(en);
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
