/**
 * Japan time — the one time zone for a video's date and year everywhere on the
 * site (#309): the collab view's branch matrix and share of collabs (#418), the
 * chart buckets, the cards and the talent pages. A stream on New Year's Eve in
 * UTC lands in the same year, and on the same day, on every page and on any server.
 */

/** The zone to pass to `Intl.DateTimeFormat` for a video's date. */
export const JAPAN_TIME_ZONE = 'Asia/Tokyo';

/** Japan has no daylight saving time, so a fixed offset is exact. */
const JAPAN_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * A `Date` whose UTC fields (`getUTCFullYear`, `getUTCMonth`, `getUTCDate`,
 * `getUTCDay`, `getUTCHours`) read Japan's calendar and clock at that moment.
 * For date arithmetic only; it isn't the same instant.
 */
export function japanCalendar(epochMs: number): Date {
  return new Date(epochMs + JAPAN_OFFSET_MS);
}

/** The Japan year of a time in epoch milliseconds; `NaN` for an unreadable time. */
export function japanYear(epochMs: number): number {
  return japanCalendar(epochMs).getUTCFullYear();
}
