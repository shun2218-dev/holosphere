/**
 * 「今週のお祝い」 on the activity view (#419): who is celebrated first, who in the
 * week after, and who later in the month.
 *
 * Pure: "today" comes in as `referenceDate`. The caller counts it in Japan
 * (`japanToday`), as hololive does. In UTC, from midnight to 9am in Japan it is still
 * the day before, which once showed today's celebration as tomorrow's.
 */
import type { Talent } from '../types';
import { buildCelebrationCalendar } from './calendar';

/** One talent's celebrations on one day: a birthday, an anniversary, or both. */
export interface CelebrationEntry {
  talentId: string;
  name: string;
  color: string;
  /** The day it is celebrated, `YYYY-MM-DD`. */
  date: string;
  /** 0 is today. */
  daysUntil: number;
  birthday: boolean;
  /** Which debut anniversary it is, or null when it isn't one. */
  anniversary: number | null;
}

export interface CelebrationWeek {
  /**
   * The first day with a celebration: today when there is one, otherwise the next
   * one. Everyone celebrated that day. Empty when there is nothing within the horizon.
   */
  lead: CelebrationEntry[];
  /** After the lead day, up to 7 days from today. */
  week: CelebrationEntry[];
  /** After that, up to the horizon. */
  later: CelebrationEntry[];
}

/** The week's rows reach this many days from today. */
export const WEEK_DAYS = 7;

/** `YYYY-MM-DD`, `days` after `referenceDate`. */
export function addDays(referenceDate: string, days: number): string {
  const [year, month, day] = referenceDate.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Plan the section from the roster. A talent with a birthday and an anniversary on
 * the same day is one entry. Soonest first, then by name, as `buildCelebrationCalendar`
 * orders them.
 */
export function planCelebrationWeek(
  talents: readonly Talent[],
  referenceDate: string,
  horizonDays = 30,
): CelebrationWeek {
  const entries: CelebrationEntry[] = [];
  const byKey = new Map<string, CelebrationEntry>();
  for (const c of buildCelebrationCalendar(talents, { referenceDate, horizonDays })) {
    const key = `${c.talentId}:${c.daysUntil}`;
    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        talentId: c.talentId,
        name: c.name,
        color: c.color,
        date: addDays(referenceDate, c.daysUntil),
        daysUntil: c.daysUntil,
        birthday: false,
        anniversary: null,
      };
      byKey.set(key, entry);
      entries.push(entry);
    }
    if (c.kind === 'birthday') entry.birthday = true;
    else entry.anniversary = c.yearsSince ?? null;
  }

  const first = entries[0];
  if (!first) return { lead: [], week: [], later: [] };
  const leadDay = first.daysUntil;
  return {
    lead: entries.filter((e) => e.daysUntil === leadDay),
    week: entries.filter((e) => e.daysUntil > leadDay && e.daysUntil <= WEEK_DAYS),
    later: entries.filter((e) => e.daysUntil > leadDay && e.daysUntil > WEEK_DAYS),
  };
}
