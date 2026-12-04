/**
 * The viewer's own clock beside Japan time, for the English site (#431).
 *
 * Dates and hours on HoloSphere are Japan's: a birthday is a day in Japan, and the
 * stream heatmap counts hours in Japan. These helpers only add "what that is for you".
 * They never change which day something is, or how days are counted.
 *
 * Japan has no daylight saving time, so a day in Japan always starts at 15:00 UTC.
 */

/** Japan is UTC+9 all year. */
export const JAPAN_OFFSET_MINUTES = 9 * 60;

const MINUTES_PER_DAY = 24 * 60;

/** A viewer whose clock differs from Japan's. */
export interface ViewerZone {
  /** The IANA name: `America/New_York`. */
  timeZone: string;
  /** `New York`, from the IANA name. */
  city: string;
  /** `EST`, or `GMT+1` where the language has no abbreviation. */
  abbreviation: string;
  /**
   * How far behind Japan the viewer is today, in minutes: 840 for New York in winter.
   * Negative when they are ahead of Japan (New Zealand).
   */
  minutesBehindJapan: number;
}

/** The time zone's offset from UTC at `at`, in minutes: −300 for New York in winter. */
export function offsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const wall = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  // The wall clock has whole seconds only.
  return Math.round((wall - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** `New York` for `America/New_York`; `UTC` for `UTC`. */
export function cityOf(timeZone: string): string {
  return (timeZone.split('/').at(-1) ?? timeZone).replace(/_/g, ' ');
}

/**
 * The viewer's zone, or null when there is nothing to add: their clock reads the same
 * as Japan's today, or the name isn't a time zone this browser knows.
 */
export function viewerZone(timeZone: string | null | undefined, now: Date): ViewerZone | null {
  if (!timeZone) return null;
  let offset: number;
  let abbreviation: string;
  try {
    offset = offsetMinutes(timeZone, now);
    abbreviation =
      new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
        .formatToParts(now)
        .find((part) => part.type === 'timeZoneName')?.value ?? timeZone;
  } catch {
    return null;
  }
  if (Number.isNaN(offset) || offset === JAPAN_OFFSET_MINUTES) return null;
  return {
    timeZone,
    city: cityOf(timeZone),
    abbreviation,
    minutesBehindJapan: JAPAN_OFFSET_MINUTES - offset,
  };
}

/** `New York (EST)`, or just `UTC` when the two are the same. */
export function zoneLabel(zone: ViewerZone): string {
  return zone.city === zone.abbreviation ? zone.city : `${zone.city} (${zone.abbreviation})`;
}

/** The moment a day in Japan (`YYYY-MM-DD`) starts. */
export function japanDayStart(date: string): Date {
  return new Date(`${date.slice(0, 10)}T00:00:00+09:00`);
}

/** The moment the day after `date` starts in Japan: the end of `date`. */
export function japanDayEnd(date: string): Date {
  return new Date(japanDayStart(date).getTime() + MINUTES_PER_DAY * 60_000);
}

/** Where an hour in Japan falls on the viewer's clock, at today's offset. */
export interface ShiftedHour {
  /** 0 is Monday, as in the heatmap. */
  weekday: number;
  /** Minutes after the viewer's midnight. */
  minutes: number;
  /** −1 for the day before, 1 for the day after. */
  dayShift: -1 | 0 | 1;
}

/**
 * Japan's `hour` on `weekday` (0 is Monday), on the viewer's clock. Uses one offset
 * for every hour ("today's offset"), so in a zone with daylight saving time the
 * answer moves by an hour between summer and winter.
 */
export function shiftJapanHour(
  weekday: number,
  hour: number,
  minutesBehindJapan: number,
): ShiftedHour {
  const total = hour * 60 - minutesBehindJapan;
  const dayShift = Math.floor(total / MINUTES_PER_DAY) as -1 | 0 | 1;
  const minutes = total - dayShift * MINUTES_PER_DAY;
  return { weekday: (weekday + dayShift + 7) % 7, minutes, dayShift };
}

/** `8 AM`, `10:30 AM`: a time of day, with minutes only when they aren't zero. */
export function formatClock(minutes: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: minutes % 60 === 0 ? undefined : '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2024, 0, 1, 0, minutes)));
}

/** `14h`, `3.5h`: how far apart the clocks are, in hours, without a sign. */
export function hoursApart(zone: ViewerZone): number {
  return Math.abs(zone.minutesBehindJapan) / 60;
}
