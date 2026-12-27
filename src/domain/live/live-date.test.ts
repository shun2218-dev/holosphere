import { expect, it } from 'vitest';

import { countDays, longLiveDate, shortLiveDate, shortLiveDates, shortWeekday } from './live-date';

const dates = (startDate: string, endDate = startDate) => ({ startDate, endDate });

it('leaves out of the short date what the start already says', () => {
  expect(shortLiveDate(dates('2024-01-31'))).toBe('01.31');
  expect(shortLiveDate(dates('2025-08-23', '2025-08-24'))).toBe('08.23–24');
  expect(shortLiveDate(dates('2024-11-14', '2024-12-28'))).toBe('11.14–12.28');
  expect(shortLiveDate(dates('2025-07-12', '2026-02-27'))).toBe('07.12–2026.02.27');
});

it('writes days apart each on their own, with the year where it changes', () => {
  expect(shortLiveDates([dates('2024-11-14'), dates('2024-12-10')])).toEqual(['11.14', '12.10']);
  expect(shortLiveDates([dates('2025-08-03'), dates('2026-02-27'), dates('2026-03-01')])).toEqual([
    '08.03',
    '2026.02.27',
    '03.01',
  ]);
});

it('writes the days in full in both languages', () => {
  expect(longLiveDate(dates('2024-01-31'), 'ja')).toBe('2024年1月31日');
  expect(longLiveDate(dates('2024-01-31'), 'en')).toBe('January 31, 2024');
  const ja = (start: string, end: string) => longLiveDate(dates(start, end), 'ja');
  expect(ja('2025-03-08', '2025-03-09')).toBe('2025年3月8日〜9日');
  expect(ja('2024-11-14', '2024-12-28')).toBe('2024年11月14日〜12月28日');
  expect(ja('2025-07-12', '2026-02-27')).toBe('2025年7月12日〜2026年2月27日');
  expect(longLiveDate(dates('2025-03-08', '2025-03-09'), 'en')).toMatch(/^March 8.+9, 2025$/);
});

it('counts the days and names the weekdays of a stop', () => {
  const oneDay = { startDate: '2025-07-12', endDate: '2025-07-12' };
  const overMonths = { startDate: '2026-09-30', endDate: '2026-10-01' };
  expect([oneDay, overMonths].map(countDays)).toEqual([1, 2]);
  expect([shortWeekday(oneDay, 'ja'), shortWeekday(oneDay, 'en')]).toEqual(['土', 'Sat']);
  expect([shortWeekday(overMonths, 'ja'), shortWeekday(overMonths, 'en')]).toEqual([
    '水–木',
    'Wed–Thu',
  ]);
});
