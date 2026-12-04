/**
 * 「この7日」 per music video (#432): the pure rules behind the `music_video_gains` rollup. "Music
 * video" here means one tagged `cover`, `original`, `dance` or `singing_stream` (歌枠 included, for
 * the talent music page's 歌枠 tab).
 *
 * The gain runs from the end of the UTC day 7 days before the video's latest reading to that
 * reading. `video_stats_history` only gets a row when a count changed, so the count 7 days ago is
 * the newest row from before then, carried forward. That is a real record of the day only when the
 * video was read close to it: either that row is itself from the last {@link STALE_DAYS} days
 * before, or the metrics sweep ran then (it reads every video, so a day it ran without a row for
 * this video is a day its count did not change). Otherwise the 7 days have no record at their
 * start and the gain is unknown: no row, and the page shows 「—」. The same rule as the weekly bars
 * (`weekly-views.ts`), so the two never disagree about which days have a record.
 *
 * The base is the last reading on or before that day, so the span is not exactly 7 days (a
 * reading late on the day: about 6 and a bit). Each row keeps when its base is from (`fromAt`),
 * and the estimate divides by the real span.
 *
 * A video published inside the 7 days gained every view it has in them, so its count 7 days ago
 * is 0; so does one published on the start day itself and not read before its end. A video whose
 * latest reading is more than {@link STALE_DAYS} days older than the latest
 * sweep is no longer being read (removed, made private): its 7 days are not this week's, so it is
 * left out.
 *
 * Pure and deterministic: no clock, no I/O.
 */

import { GAIN_WINDOW_DAYS } from '../domain/song/song-growth';
import { STALE_DAYS } from '../domain/talent/weekly-views';

export { GAIN_WINDOW_DAYS };

/** One music video, as the job reads it. */
export interface SongGainInput {
  videoId: string;
  /** ISO-8601 publish time. */
  startedAt: string;
  /** The latest reading (`video_stats`); null when the count is hidden. */
  viewCount: number | null;
  /** When it was read (`video_stats.fetched_at`, ISO-8601). */
  fetchedAt: string;
  /** The newest history row before the window, if any (ISO-8601). */
  baseAt: string | null;
  /** Its view count. */
  baseViews: number | null;
}

/** One row of `music_video_gains`. */
export interface SongGainRow {
  videoId: string;
  /** Never negative: a count that fell (a correction) gained 0. */
  viewsGained: number;
  /**
   * ISO-8601: when the base count is known for, so `toAt − fromAt` is the real span (about
   * 6 to 7+ days, not exactly 7). The base row's time; the start of a later sweep day that
   * found the count unchanged; or the publish time of a video counted from 0.
   */
  fromAt: string;
  /** ISO-8601: the reading it runs to. */
  toAt: string;
}

const MS_PER_DAY = 86_400_000;

const dayNumber = (iso: string): number => Math.floor(Date.parse(iso) / MS_PER_DAY);

/**
 * The gain of each video it can be told for. `sweepDays` are the UTC days (`YYYY-MM-DD`) the
 * metrics sweep ran (`fetchSweepDays`); unparseable inputs are skipped, never guessed.
 */
export function buildSongGains(
  inputs: readonly SongGainInput[],
  sweepDays: Iterable<string>,
): SongGainRow[] {
  const sweeps = [...sweepDays]
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .map((day) => dayNumber(`${day}T00:00:00Z`))
    .sort((a, b) => a - b);
  const latestSweep = sweeps.length > 0 ? sweeps[sweeps.length - 1] : null;
  /** The latest sweep day in `[from, to]`, or null. */
  const sweepIn = (from: number, to: number): number | null => {
    for (let i = sweeps.length - 1; i >= 0; i--) {
      if (sweeps[i] <= to) return sweeps[i] >= from ? sweeps[i] : null;
    }
    return null;
  };

  const rows: SongGainRow[] = [];
  for (const input of inputs) {
    if (input.viewCount === null || !Number.isFinite(input.viewCount)) continue;
    const toMs = Date.parse(input.fetchedAt);
    if (!Number.isFinite(toMs)) continue;
    const endDay = dayNumber(input.fetchedAt);
    // No longer read by the sweep: these 7 days aren't this week's.
    if (latestSweep !== null && latestSweep - endDay > STALE_DAYS) continue;
    const baseDay = endDay - GAIN_WINDOW_DAYS;

    let base: number | null = null;
    let fromMs = Number.NaN;
    const publishedMs = Date.parse(input.startedAt);
    const publishedDay = Number.isFinite(publishedMs) ? dayNumber(input.startedAt) : null;
    if (publishedDay !== null && publishedDay > baseDay) {
      // Published inside the 7 days: every view it has came in them.
      base = 0;
      fromMs = publishedMs;
    } else if (input.baseAt !== null && input.baseViews !== null) {
      const baseMs = Date.parse(input.baseAt);
      if (!Number.isFinite(baseMs)) continue;
      const rowDay = dayNumber(input.baseAt);
      if (rowDay > baseDay) continue; // Not a reading from before the window.
      // The day the carried count was last confirmed: its own row, or a later sweep.
      const confirmed = Math.max(rowDay, sweepIn(rowDay, baseDay) ?? rowDay);
      if (baseDay - confirmed <= STALE_DAYS) {
        base = input.baseViews;
        // A later sweep saw the same count sometime that day: count from its start.
        fromMs = confirmed === rowDay ? baseMs : confirmed * MS_PER_DAY;
      }
    } else if (publishedDay === baseDay && input.baseAt === null) {
      // Published on the day the window starts from, and not read before its end: it had
      // no views before it was published, so it counts from 0 like a video inside the 7 days.
      base = 0;
      fromMs = publishedMs;
    }
    if (base === null || !Number.isFinite(fromMs) || fromMs >= toMs) continue;

    rows.push({
      videoId: input.videoId,
      viewsGained: Math.max(0, input.viewCount - base),
      fromAt: new Date(fromMs).toISOString(),
      toAt: new Date(toMs).toISOString(),
    });
  }
  return rows.sort((a, b) => a.videoId.localeCompare(b.videoId));
}
