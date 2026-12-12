import type { Granularity } from '@/domain/buckets';
import type { Locale } from '@/i18n/config';

/**
 * A length of time in words: `1時間16分` or `1h 16m`. From 100 hours, it's rounded
 * to whole hours (`3,210時間` or `3,210h`). Below zero is `0分` / `0m`: every caller
 * passes a length or a total, which can't be negative, so a negative value is bad
 * data (like the heatmap, which counts it as 0) and never 「-1時間-5分」.
 */
export function formatDuration(minutes: number, locale: Locale): string {
  const total = Math.max(0, Math.round(minutes));
  const [hourUnit, minuteUnit, gap] = locale === 'ja' ? ['時間', '分', ''] : ['h', 'm', ' '];
  if (total >= 6000) {
    return `${new Intl.NumberFormat(locale).format(Math.round(total / 60))}${hourUnit}`;
  }
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest}${minuteUnit}`;
  return rest === 0 ? `${hours}${hourUnit}` : `${hours}${hourUnit}${gap}${rest}${minuteUnit}`;
}

/**
 * A count, short: `99.9万`, `4,977万`, `1.9億`, `49.8M`. One decimal only while
 * the number before the unit is below 100. Below 10,000 it is the whole number
 * with separators (`9,999`), never a decimal (#378).
 */
export function formatCount(value: number, locale: Locale): string {
  if (Math.abs(value) < 10_000) {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
  }
  const compact = (maximumFractionDigits: number) =>
    new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits,
      useGrouping: 'always',
    });
  const parts = compact(1).formatToParts(value);
  const before = parts
    .filter((part) => part.type === 'integer')
    .map((part) => part.value)
    .join('');
  return Number(before) >= 100
    ? compact(0).format(value)
    : parts.map((part) => part.value).join('');
}

/**
 * {@link formatCount} split in two, so the unit (`万`, `M`) can be set smaller than
 * the figure: `4,871` + `万`, `49.8` + `M`, `812` + ``.
 */
export function splitCount(value: number, locale: Locale): { number: string; suffix: string } {
  const text = formatCount(value, locale);
  const compact = /[^\d.,\s]+$/u.exec(text);
  return compact
    ? { number: text.slice(0, compact.index).trimEnd(), suffix: compact[0] }
    : { number: text, suffix: '' };
}

/** The start of a chart's bucket: `2025年7月`, `July 2025`. A week or day is a full date. */
export function formatPeriod(start: string, granularity: Granularity, locale: Locale): string {
  const options: Intl.DateTimeFormatOptions =
    granularity === 'year'
      ? { year: 'numeric' }
      : granularity === 'month'
        ? { year: 'numeric', month: 'long' }
        : { year: 'numeric', month: 'short', day: 'numeric' };
  // A bucket start is its Japan calendar date written at 00:00 UTC (`@/domain/buckets`).
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(start));
}
