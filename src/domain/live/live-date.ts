import type { Live } from './live';

type Dates = Pick<Live, 'startDate' | 'endDate'>;

/** `08.23`, `08.23–24`, `11.14–12.28`, or `07.12–2026.02.27`: a row under its year. */
export function shortLiveDate({ startDate, endDate }: Dates): string {
  const [year, month, day] = startDate.split('-');
  const [endYear, endMonth, endDay] = endDate.split('-');
  const start = `${month}.${day}`;
  if (startDate === endDate) return start;
  if (year !== endYear) return `${start}–${endYear}.${endMonth}.${endDay}`;
  return month === endMonth ? `${start}–${endDay}` : `${start}–${endMonth}.${endDay}`;
}

/**
 * Days that aren't in a row, each written short: `11.14`, `12.10`. The year is there
 * where it changes: `07.12`, `2026.02.27`.
 */
export function shortLiveDates(days: readonly Dates[]): string[] {
  const yearOf = (date: string | undefined) => date?.slice(0, 4);
  return days.map((day, index) => {
    const isNewYear = index > 0 && yearOf(day.startDate) !== yearOf(days[index - 1].endDate);
    return `${isNewYear ? `${yearOf(day.startDate)}.` : ''}${shortLiveDate(day)}`;
  });
}

const DAY = { day: 'numeric' } as const;
const MONTH_DAY = { ...DAY, month: 'long' } as const;
const FULL = { ...MONTH_DAY, year: 'numeric' } as const;

/** 「2025年3月8日〜9日」, "March 8 – 9, 2025": in full, for the live's own page. */
export function longLiveDate({ startDate, endDate }: Dates, locale: string): string {
  // Days, not moments: read and written in UTC, so no time zone can move them.
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (startDate === endDate) return format(FULL).format(start);
  if (locale !== 'ja') return format(FULL).formatRange(start, end);
  // `formatRange` writes a Japanese range as 2025/03/08～2025/03/09.
  const sameMonth = startDate.slice(0, 7) === endDate.slice(0, 7);
  const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
  const rest = sameMonth ? DAY : sameYear ? MONTH_DAY : FULL;
  return `${format(FULL).format(start)}〜${format(rest).format(end)}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** How many days, from the first to the last. */
export function countDays({ startDate, endDate }: Dates): number {
  return Math.round((Date.parse(endDate) - Date.parse(startDate)) / DAY_MS) + 1;
}

/** 「土」, "Sat", or 「火–水」 for more than one day. */
export function shortWeekday({ startDate, endDate }: Dates, locale: string): string {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const days = startDate === endDate ? [startDate] : [startDate, endDate];
  return days.map((day) => format.format(new Date(`${day}T00:00:00Z`))).join('–');
}
