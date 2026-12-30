import type { Live } from './live';

/** Days on which there is a show, first to last. */
export interface LiveDays {
  startDate: string;
  endDate: string;
}

export interface CalendarLive {
  live: Live;
  /** Its days in this month, in order. */
  days: LiveDays[];
}

export interface CalendarMonth {
  /** `YYYY-MM` */
  month: string;
  /** The weekday of the 1st, from 0 (Sunday). */
  firstWeekday: number;
  dayCount: number;
  /** In the order of their first day here. */
  lives: CalendarLive[];
}

/** A tour is on only on the days of its stops, not on the days between them. */
export function daysOf(live: Live): readonly LiveDays[] {
  return live.stops ?? [live];
}

/**
 * The live with only the stops this talent was a guest at, when they weren't at all of
 * them. As it was when it is their own, or when no stop names them.
 */
export function onTheirDays(live: Live, talentId: string | null): Live {
  if (talentId === null || live.performers.includes(talentId)) return live;
  const stops = live.stops?.filter(({ guests }) => guests?.includes(talentId));
  return stops?.length ? { ...live, stops } : live;
}

/** Whether there is a show on this day (`YYYY-MM-DD`). */
export function hasShowOn(days: readonly LiveDays[], day: string): boolean {
  return days.some(({ startDate, endDate }) => startDate <= day && day <= endDate);
}

/** Every year in which one of these lives has a show, oldest first. */
export function calendarYears(lives: readonly Live[]): number[] {
  const years = lives.flatMap(daysOf).flatMap(({ startDate, endDate }) => {
    const first = yearOf(startDate);
    return Array.from({ length: yearOf(endDate) - first + 1 }, (_, index) => first + index);
  });
  return [...new Set(years)].toSorted((a, b) => a - b);
}

/**
 * The year to show: the one asked for, or the nearest that has a live. When none is
 * asked for, the year of the next show, or the last year when nothing is to come.
 * Null when there are no lives.
 */
export function chooseYear(
  lives: readonly Live[],
  asked: number | null,
  today: string,
): number | null {
  const years = calendarYears(lives);
  const last = years.at(-1);
  if (last === undefined) return null;
  if (asked !== null) {
    return years.reduce((best, year) =>
      Math.abs(year - asked) <= Math.abs(best - asked) ? year : best,
    );
  }
  const next = lives
    .flatMap(daysOf)
    .filter(({ endDate }) => endDate >= today)
    // One that is on now counts from today.
    .map(({ startDate }) => later(startDate, today))
    .toSorted()[0];
  return next === undefined ? last : yearOf(next);
}

/** The twelve months of a year, each with the lives that have a show in it. */
export function calendarMonths(lives: readonly Live[], year: number): CalendarMonth[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, '0')}`;
    // Days, not moments: in UTC, so no time zone can move them.
    const dayCount = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
    const first = `${month}-01`;
    const last = `${month}-${dayCount}`;
    return {
      month,
      firstWeekday: new Date(Date.UTC(year, index, 1)).getUTCDay(),
      dayCount,
      lives: lives
        .map((live) => ({
          live,
          days: daysOf(live)
            .filter(({ startDate, endDate }) => startDate <= last && endDate >= first)
            .map(({ startDate, endDate }) => ({
              startDate: later(startDate, first),
              endDate: endDate < last ? endDate : last,
            })),
        }))
        .filter(({ days }) => days.length > 0)
        .toSorted(
          (a, b) =>
            a.days[0].startDate.localeCompare(b.days[0].startDate) ||
            a.live.slug.localeCompare(b.live.slug),
        ),
    };
  });
}

const yearOf = (date: string) => Number(date.slice(0, 4));
const later = (a: string, b: string) => (a > b ? a : b);
