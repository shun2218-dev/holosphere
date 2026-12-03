/**
 * The talent page's 「次のお祝い」 line: their next birthday or debut anniversary.
 *
 * Birthdays and debut dates are dates without a time, kept as they are. "Today" is
 * the date in Japan (hololive's calendar), not UTC: in UTC, from midnight to 9am in
 * Japan it is still the day before (#309).
 */
import type { Talent } from '../types';
import { buildCelebrationCalendar } from './calendar';

/** Today's date in Japan, as `YYYY-MM-DD`. */
export function japanToday(now: Date): string {
  // `en-CA` writes dates as `YYYY-MM-DD`.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export interface NextCelebration {
  /**
   * The day it is celebrated, `YYYY-MM-DD`. A 29 February birthday is 1 March in a
   * year that isn't a leap year, as `buildCelebrationCalendar` counts it.
   */
  date: string;
  /** 0 is today. */
  daysUntil: number;
  birthday: boolean;
  /** Which anniversary it is, or null when it isn't one. */
  anniversary: number | null;
}

/**
 * The soonest birthday or debut anniversary on or after `referenceDate`, merged
 * when both fall on the same day. Null when there is neither (no birthday on file,
 * and the first anniversary is over a year away).
 */
export function nextCelebration(talent: Talent, referenceDate: string): NextCelebration | null {
  // 366 days reaches a 29 February from any day.
  const upcoming = buildCelebrationCalendar([talent], {
    referenceDate,
    horizonDays: 366,
  });
  const first = upcoming[0];
  if (!first) return null;
  const sameDay = upcoming.filter((c) => c.daysUntil === first.daysUntil);
  const anniversary = sameDay.find((c) => c.kind === 'debut-anniversary');
  // The day that was counted, not the day on file: they differ for 29 February.
  const [year, month, day] = referenceDate.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + first.daysUntil))
    .toISOString()
    .slice(0, 10);
  return {
    date,
    daysUntil: first.daysUntil,
    birthday: sameDay.some((c) => c.kind === 'birthday'),
    anniversary: anniversary?.yearsSince ?? null,
  };
}

export interface NextCelebrationLabels {
  line: string;
  birthday: string;
  anniversary: string;
  both: string;
  today: string;
  tomorrow: string;
  inDays: string;
  /** Suffixes by `Intl.PluralRules` ordinal category: "st", "nd"… in English. */
  ordinal: Record<Intl.LDMLPluralRule, string>;
}

const fill = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));

/** 「次のお祝い　誕生日とデビュー9周年、3月22日（あと110日）」 */
export function formatNextCelebration(
  next: NextCelebration,
  labels: NextCelebrationLabels,
  locale: string,
): string {
  // A date without a time: read as UTC, so the day never moves.
  const date = new Intl.DateTimeFormat(locale, {
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${next.date}T00:00:00Z`));

  const anniversary =
    next.anniversary === null
      ? null
      : fill(labels.anniversary, {
          n: `${next.anniversary}${labels.ordinal[new Intl.PluralRules(locale, { type: 'ordinal' }).select(next.anniversary)]}`,
        });
  const birthday = next.birthday ? labels.birthday : null;
  const what =
    birthday && anniversary
      ? fill(labels.both, { a: birthday, b: anniversary })
      : (birthday ?? anniversary ?? '');

  const when =
    next.daysUntil === 0
      ? labels.today
      : next.daysUntil === 1
        ? labels.tomorrow
        : fill(labels.inDays, { n: next.daysUntil });

  return fill(labels.line, { what, date, when });
}
