/**
 * Shared chronological bucketing for the time-series visualizations.
 *
 * The category trends (`./tag/category-trends.ts`) bucket streams onto a
 * day/week/month/year grid; the date math lives here. (The stream timeline that
 * also used it was removed in #418.) All arithmetic is UTC, so results
 * never drift with the test runner's or server's local timezone.
 */

export type Granularity = 'day' | 'week' | 'month' | 'year';

const pad = (n: number): string => String(n).padStart(2, '0');

/** Start-of-day in UTC for the given instant. */
export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Monday-based start-of-week in UTC (ISO week convention). */
export function startOfUtcWeek(d: Date): Date {
  const day = startOfUtcDay(d);
  const weekday = (day.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  day.setUTCDate(day.getUTCDate() - weekday);
  return day;
}

/** The start instant of the bucket the given date falls into. */
export function bucketStart(date: Date, granularity: Granularity): Date {
  switch (granularity) {
    case 'day':
      return startOfUtcDay(date);
    case 'week':
      return startOfUtcWeek(date);
    case 'month':
      return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    case 'year':
      return new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  }
}

/**
 * Sortable, human-readable key for a bucket start:
 *   - day / week-start → "YYYY-MM-DD"
 *   - month            → "YYYY-MM"
 *   - year             → "YYYY"
 */
export function bucketKey(start: Date, granularity: Granularity): string {
  const y = start.getUTCFullYear();
  const m = pad(start.getUTCMonth() + 1);
  if (granularity === 'year') return `${y}`;
  if (granularity === 'month') return `${y}-${m}`;
  return `${y}-${m}-${pad(start.getUTCDate())}`;
}
