import { describe, expect, it } from 'vitest';

import type { Live } from './live';
import { calendarMonths, calendarYears, chooseYear, onTheirDays } from './live-calendar';

const place = { ja: '', en: '' };
function live(slug: string, startDate: string, endDate = startDate, stops?: string[]): Live {
  return {
    slug,
    title: slug,
    kind: 'solo',
    startDate,
    endDate,
    venue: null,
    performers: [],
    guests: [],
    stops: stops?.map((day) => ({ startDate: day, endDate: day, city: place, venue: place })),
    siteUrl: null,
    sources: [],
    reviewedOn: '2026-12-27',
  };
}

const LIVES = [
  live('new-year', '2024-12-31', '2025-01-01'),
  live('tour', '2025-07-12', '2027-02-27', ['2025-07-12', '2025-07-27', '2027-02-27']),
  live('early', '2025-07-01', '2025-07-02'),
];

describe('calendarYears', () => {
  it('has the years with a show, and not one a tour only passes through', () => {
    expect(calendarYears(LIVES)).toEqual([2024, 2025, 2027]);
    expect(calendarYears([])).toEqual([]);
  });
});

describe('onTheirDays', () => {
  it('leaves only the stops a guest was at', () => {
    const [first, ...rest] = LIVES[1].stops ?? [];
    const tour: Live = {
      ...LIVES[1],
      performers: ['miko'],
      guests: ['watame', 'towa'],
      stops: [{ ...first, guests: ['watame'] }, ...rest],
    };
    expect(onTheirDays(tour, 'watame').stops).toEqual([{ ...first, guests: ['watame'] }]);
    // Their own tour, nobody chosen, and a guest no stop names: every day.
    for (const talentId of ['miko', null, 'towa']) expect(onTheirDays(tour, talentId)).toBe(tour);
    expect(onTheirDays(LIVES[0], 'watame')).toBe(LIVES[0]);
  });
});

describe('chooseYear', () => {
  it('opens on the next show, or on the last year when there is none', () => {
    expect(chooseYear(LIVES, null, '2025-06-01')).toBe(2025);
    expect(chooseYear(LIVES, null, '2025-07-28')).toBe(2027);
    expect(chooseYear(LIVES, null, '2030-01-01')).toBe(2027);
    // On since last year: this year is the one to show.
    expect(chooseYear(LIVES, null, '2025-01-01')).toBe(2025);
  });

  it('shows the year asked for, or the nearest with a live', () => {
    expect(chooseYear(LIVES, 2024, '2025-06-01')).toBe(2024);
    expect(chooseYear(LIVES, 2026, '2025-06-01')).toBe(2027);
    expect(chooseYear(LIVES, 1999, '2025-06-01')).toBe(2024);
    expect(chooseYear([], 2025, '2025-06-01')).toBeNull();
  });
});

describe('calendarMonths', () => {
  it('starts each month on its weekday, and knows a leap year', () => {
    const months = calendarMonths([], 2024);
    expect(months).toHaveLength(12);
    // 1 February 2024 was a Thursday.
    expect(months[1]).toEqual({ month: '2024-02', firstWeekday: 4, dayCount: 29, lives: [] });
    expect(calendarMonths([], 2027)[1].dayCount).toBe(28);
  });

  it('puts a live only on the days it has a show, in the order of the month', () => {
    const july = calendarMonths(LIVES, 2025)[6];
    expect(july.lives.map(({ live: { slug }, days }) => [slug, days])).toEqual([
      ['early', [{ startDate: '2025-07-01', endDate: '2025-07-02' }]],
      [
        'tour',
        [
          expect.objectContaining({ startDate: '2025-07-12', endDate: '2025-07-12' }),
          expect.objectContaining({ startDate: '2025-07-27', endDate: '2025-07-27' }),
        ],
      ],
    ]);
    expect(calendarMonths(LIVES, 2025)[7].lives).toEqual([]);
  });

  it('cuts a live that runs over the end of a month', () => {
    const daysIn = (year: number, month: number) =>
      calendarMonths(LIVES, year)[month - 1].lives[0].days;
    expect(daysIn(2024, 12)).toEqual([{ startDate: '2024-12-31', endDate: '2024-12-31' }]);
    expect(daysIn(2025, 1)).toEqual([{ startDate: '2025-01-01', endDate: '2025-01-01' }]);
  });
});
