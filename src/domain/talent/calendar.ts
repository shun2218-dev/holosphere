/**
 * Upcoming celebrations — character birthdays and debut anniversaries.
 *
 * Pure and deterministic: "today" is passed in as `referenceDate` (never read
 * from the system clock), mirroring the UTC-deterministic style of `timeline.ts`
 * so the output is unit-testable. All date math is day-granular UTC.
 *
 * Leap-day handling: a Feb-29 occurrence in a non-leap year rolls forward to
 * Mar-1 (via the native `Date` rollover), so it is never silently dropped.
 */
import type { Talent } from '../types';

export type CelebrationKind = 'birthday' | 'debut-anniversary';

/** The parts of a talent a celebration is worked out from. */
export type CelebrationTalent = Pick<Talent, 'id' | 'name' | 'color' | 'birthday' | 'debutDate'>;

export interface Celebration {
  talentId: string;
  name: string;
  color: string;
  kind: CelebrationKind;
  /** Source month-day as "MM-DD" (the talent's actual birthday/debut day). */
  monthDay: string;
  /** Whole days from the reference date to the next occurrence (0 = today). */
  daysUntil: number;
  /** For debut anniversaries, the number this upcoming occurrence marks. */
  yearsSince?: number;
}

export interface CelebrationCalendarOptions {
  /** "YYYY-MM-DD" anchor for "today", passed in for determinism. */
  referenceDate: string;
  /** Inclusive look-ahead window in days. Default 30. */
  horizonDays?: number;
}

const MS_PER_DAY = 86_400_000;
const DEFAULT_HORIZON_DAYS = 30;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Start-of-day UTC for an instant. */
function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

/**
 * The first occurrence of `month`/`day` on or after `ref` (UTC, day-granular).
 * Returns the calendar year the occurrence lands in so callers can compute an
 * anniversary count. Feb-29 in a non-leap year rolls to Mar-1.
 */
function nextOccurrence(ref: Date, month: number, day: number): { date: Date; year: number } {
  const refYear = ref.getUTCFullYear();
  for (let year = refYear; year <= refYear + 1; year += 1) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getTime() >= ref.getTime()) return { date, year };
  }
  // Unreachable in practice; keeps the return type non-nullable.
  return { date: new Date(Date.UTC(refYear + 1, month - 1, day)), year: refYear + 1 };
}

/**
 * Collect the birthdays and debut anniversaries falling within `horizonDays` of
 * the reference date, sorted soonest-first (ties broken by name).
 */
export function buildCelebrationCalendar(
  talents: readonly CelebrationTalent[],
  options: CelebrationCalendarOptions,
): Celebration[] {
  const parsedRef = new Date(options.referenceDate);
  if (Number.isNaN(parsedRef.getTime())) return [];
  const ref = startOfUtcDay(parsedRef);
  const horizon = options.horizonDays ?? DEFAULT_HORIZON_DAYS;

  const out: Celebration[] = [];

  for (const talent of talents) {
    // Birthday ("MM-DD", may be null/unknown).
    if (talent.birthday) {
      const [month, day] = talent.birthday.split('-').map(Number);
      if (Number.isInteger(month) && Number.isInteger(day)) {
        const { date } = nextOccurrence(ref, month, day);
        const daysUntil = daysBetween(ref, date);
        if (daysUntil >= 0 && daysUntil <= horizon) {
          out.push({
            talentId: talent.id,
            name: talent.name,
            color: talent.color,
            kind: 'birthday',
            monthDay: talent.birthday,
            daysUntil,
          });
        }
      }
    }

    // Debut anniversary (from the full "YYYY-MM-DD" debut date).
    const debut = new Date(talent.debutDate);
    if (!Number.isNaN(debut.getTime())) {
      const month = debut.getUTCMonth() + 1;
      const day = debut.getUTCDate();
      const { date, year } = nextOccurrence(ref, month, day);
      const daysUntil = daysBetween(ref, date);
      const yearsSince = year - debut.getUTCFullYear();
      if (daysUntil >= 0 && daysUntil <= horizon && yearsSince >= 1) {
        out.push({
          talentId: talent.id,
          name: talent.name,
          color: talent.color,
          kind: 'debut-anniversary',
          monthDay: `${pad2(month)}-${pad2(day)}`,
          daysUntil,
          yearsSince,
        });
      }
    }
  }

  out.sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name));
  return out;
}
