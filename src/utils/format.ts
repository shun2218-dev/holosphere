import type { Granularity } from '@/domain/buckets';
import { JAPAN_TIME_ZONE, japanYear } from '@/domain/japan-year';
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

interface CountUnit {
  size: number;
  suffix: string;
  /** Decimals while the number before the unit is below 100, and from there. */
  decimals: readonly [number, number];
}

/** Largest first. Every view milestone (`view-milestones.ts`) can be written exactly. */
const COUNT_UNITS: Record<Locale, readonly CountUnit[]> = {
  ja: [
    { size: 100_000_000, suffix: '億', decimals: [2, 2] },
    { size: 10_000, suffix: '万', decimals: [1, 0] },
  ],
  en: [
    { size: 1_000_000_000, suffix: 'B', decimals: [2, 2] },
    { size: 1_000_000, suffix: 'M', decimals: [1, 0] },
    { size: 1_000, suffix: 'K', decimals: [1, 0] },
  ],
};

/** Shown for a count that isn't a number, as for an unknown one elsewhere on the site. */
const NO_COUNT = '—';

/** The unit a whole number from 10,000 is written in, and the smallest step it shows. */
function countUnit(count: number, locale: Locale): CountUnit & { step: number } {
  const units = COUNT_UNITS[locale];
  const unit = units.find(({ size }) => count >= size) ?? units[units.length - 1];
  return { ...unit, step: unit.size / 10 ** unit.decimals[count >= unit.size * 100 ? 1 : 0] };
}

/**
 * A count, short: `99.9万`, `4,977万`, `1.96億`, `49.7M`, `1.05B`. **Cut off, never
 * rounded up** (#546), so a video short of a milestone never reads as if it had it:
 * 1億9,999万 is `1.99億`, not `2億`. A negative one is cut towards 0.
 *
 * 万, K and M have one decimal while the number before them is below 100, then none;
 * 億 and B have up to two. Zeros at the end are dropped (`2億`). Below 10,000 it is
 * the whole number with separators (`9,999`), never a decimal (#378).
 *
 * A value that isn't a finite number is `—`, never `NaN`, `∞` or a made-up 0. The types
 * rule it out, but some counts come from saved JSON, where a field can be missing or null.
 *
 * For what is still left to go, and for 「N以下」, use {@link formatCountUp}.
 */
export function formatCount(value: number, locale: Locale): string {
  if (!Number.isFinite(value)) return NO_COUNT;
  const whole = new Intl.NumberFormat(locale);
  const count = Math.trunc(Math.abs(value));
  const sign = value < 0 && count > 0 ? '-' : '';
  if (count < 10_000) return `${sign}${whole.format(count)}`;
  // Whole numbers only: 1.15 × 100 is 114.99… as a decimal, and would be cut to 1.14.
  const { size, suffix, step } = countUnit(count, locale);
  const rest = count % size;
  const places = `${size / step}`.length - 1;
  const decimals = `${(rest - (rest % step)) / step}`.padStart(places, '0').replace(/0+$/, '');
  const point = places > 0 && decimals ? `.${decimals}` : '';
  return `${sign}${whole.format((count - rest) / size)}${point}${suffix}`;
}

/**
 * As {@link formatCount}, but rounded **up**, for the two places where a lower number
 * would be untrue (#546): what is left before a milestone (it would come later than
 * promised), and 「N以下」 / "N or fewer" (12,345 isn't 「1.2万以下」).
 */
export function formatCountUp(value: number, locale: Locale): string {
  if (!Number.isFinite(value)) return NO_COUNT;
  const count = Math.ceil(value);
  if (count < 10_000) return formatCount(count, locale);
  const { step } = countUnit(count, locale);
  const over = count % step;
  return formatCount(over === 0 ? count : count - over + step, locale);
}

/**
 * {@link formatCount} split in two, so the unit (`万`, `M`) can be set smaller than
 * the figure: `4,871` + `万`, `49.7` + `M`, `812` + ``, `—` + ``.
 */
export function splitCount(value: number, locale: Locale): { number: string; suffix: string } {
  const text = formatCount(value, locale);
  if (text === NO_COUNT) return { number: text, suffix: '' };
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

/**
 * Month and day in Japan, for a list of videos that are mostly recent: `10月25日`, `Oct 25`.
 * The year too when it isn't this year in Japan, so an older video never looks recent.
 * `today` is the day in Japan, `YYYY-MM-DD` (`japanToday`).
 */
export function formatRecentDate(iso: string, today: string, locale: Locale): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return iso;
  return new Intl.DateTimeFormat(locale, {
    year: String(japanYear(time)) === today.slice(0, 4) ? undefined : 'numeric',
    month: locale === 'ja' ? 'long' : 'short',
    day: 'numeric',
    timeZone: JAPAN_TIME_ZONE,
  }).format(time);
}

/**
 * The day a video went up or its stream started, in words. It is the date in Japan, like the
 * rest of the site, whatever the server's zone (#309).
 */
export function formatVideoDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: JAPAN_TIME_ZONE,
  }).format(new Date(iso));
}
