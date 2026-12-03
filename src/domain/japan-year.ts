/**
 * The year a moment falls in, in Japan — the one year rule for the collab view's
 * branch matrix (request-time builder and nightly fold alike) and its share of
 * collabs (#418), so a stream on New Year's Eve in UTC lands in the same year
 * everywhere.
 */

/** Japan has no daylight saving time, so a fixed offset is exact. */
const JAPAN_OFFSET_MS = 9 * 60 * 60 * 1000;

/** The Japan year of a time in epoch milliseconds; `NaN` for an unreadable time. */
export function japanYear(epochMs: number): number {
  return new Date(epochMs + JAPAN_OFFSET_MS).getUTCFullYear();
}
