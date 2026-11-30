import type { Granularity } from '@/domain/buckets';
import type { Locale } from '@/i18n/config';

/**
 * Format a whole-minute duration as a compact `Hh Mm` string:
 * `45` → `45m`, `90` → `1h 30m`, `120` → `2h`.
 *
 * Used by the talent dashboard's airtime stats (hosted minutes, average, etc.).
 */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/**
 * A length of time in words: `1時間16分` or `1h 16m`. From 100 hours, it's rounded
 * to whole hours (`3,210時間` or `3,210h`).
 */
export function formatDuration(minutes: number, locale: Locale): string {
  const total = Math.round(minutes);
  const [hourUnit, minuteUnit, gap] = locale === 'ja' ? ['時間', '分', ''] : ['h', 'm', ' '];
  if (total >= 6000) {
    return `${new Intl.NumberFormat(locale).format(Math.round(total / 60))}${hourUnit}`;
  }
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest}${minuteUnit}`;
  return rest === 0 ? `${hours}${hourUnit}` : `${hours}${hourUnit}${gap}${rest}${minuteUnit}`;
}

/** The start of a chart's bucket: `2025年7月`, `July 2025`. A week or day is a full date. */
export function formatPeriod(start: string, granularity: Granularity, locale: Locale): string {
  const options: Intl.DateTimeFormatOptions =
    granularity === 'year'
      ? { year: 'numeric' }
      : granularity === 'month'
        ? { year: 'numeric', month: 'long' }
        : { year: 'numeric', month: 'short', day: 'numeric' };
  // Buckets are in UTC.
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(start));
}
