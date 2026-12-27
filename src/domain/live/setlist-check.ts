import type { Live, MissingSetlist } from './live';
import { countDays } from './live-date';

/**
 * A report may still come before this many days after the last day: in the pages looked
 * at for #533, the official one was updated up to 33 days after.
 */
export const CHECK_AFTER_DAYS = 35;

/** How many days after the live's last day it is: 0 on that day. */
export function daysSince({ endDate }: Pick<Live, 'endDate'>, day: string): number {
  return countDays({ startDate: endDate, endDate: day }) - 1;
}

const isDay = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  !Number.isNaN(Date.parse(day)) &&
  new Date(day).toISOString().slice(0, 10) === day;

/** An address someone could open again: `https://` alone has no page. */
const isPage = (url: string) =>
  URL.canParse(url) && new URL(url).protocol === 'https:' && new URL(url).hostname !== '';

/** Why this can't be recorded as "looked for, and found none". Empty when it can. */
export function checkProblems(
  live: Pick<Live, 'endDate'>,
  {
    checkedOn,
    sources,
  }: Pick<MissingSetlist, 'checkedOn'> & { sources: MissingSetlist['sources'] | readonly [] },
  today: string,
): string[] {
  const problems: string[] = [];
  if (sources.length === 0) problems.push('no page was looked at');
  if (sources.some(({ url }) => !isPage(url))) problems.push('a page is not an https address');
  if (!isDay(checkedOn)) return [...problems, 'checkedOn is not a date'];
  if (checkedOn > today) problems.push('checkedOn is in the future');
  if (daysSince(live, checkedOn) < CHECK_AFTER_DAYS) {
    problems.push(`checked less than ${CHECK_AFTER_DAYS} days after the last day`);
  }
  return problems;
}
