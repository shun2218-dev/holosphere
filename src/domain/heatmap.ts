/**
 * Stream activity as a weekday × hour-of-day heatmap — the "Hololive Live-Clock".
 *
 * Pure and deterministic, like the rest of `src/domain`. The only subtlety is
 * timezone: `startedAt` is an absolute instant (stored UTC), but fans reason
 * about hololive's broadcast day in JST. We therefore shift each instant by a
 * fixed offset (default +540 min = JST, which observes no DST) and then read the
 * *UTC* fields of the shifted date, so the result never depends on the runner's
 * local timezone.
 *
 * Each stream is attributed to the (weekday, hour) slot it *started* in — a v1
 * "when do streams go live" model. A future "airtime occupancy" variant could
 * spread `durationMin` across the hour-slots a long stream spans; that is a
 * superset of this and can be added without changing the cell shape.
 */
import type { Stream } from './types';

export interface HeatmapCell {
  /** 0 = Monday … 6 = Sunday (matches the timeline's ISO-week convention). */
  weekday: number;
  /** Wall-clock hour 0–23 in the configured timezone. */
  hour: number;
  /** Number of streams that started in this slot. */
  streamCount: number;
  /** Total streamed minutes attributed to this slot (by start time). */
  liveMinutes: number;
}

export interface ActivityHeatmap {
  /** Dense 7×24 grid (168 cells), row-major: weekday outer, hour inner. */
  cells: HeatmapCell[];
  /** Largest `streamCount` across cells — for normalizing colour intensity. */
  maxStreamCount: number;
  /** Largest `liveMinutes` across cells — for the airtime colour scale. */
  maxLiveMinutes: number;
  /** Offset (minutes added to UTC) used for bucketing, e.g. 540 for JST. */
  utcOffsetMinutes: number;
}

export interface ActivityHeatmapOptions {
  /**
   * Minutes added to UTC before reading weekday/hour. Defaults to +540
   * (JST, no DST) so the grid reflects hololive's home wall-clock.
   */
  utcOffsetMinutes?: number;
}

const WEEKDAYS = 7;
const HOURS = 24;
const JST_OFFSET_MINUTES = 540;
const MS_PER_MINUTE = 60_000;

/**
 * Aggregate streams into a dense 168-cell weekday × hour grid.
 *
 * Streams with an unparseable `startedAt` are skipped; negative durations are
 * clamped to zero. Cells are always present (zero-filled) so the SVG axis stays
 * stable regardless of which slots have activity.
 */
export function buildActivityHeatmap(
  streams: readonly Stream[],
  options: ActivityHeatmapOptions = {},
): ActivityHeatmap {
  const utcOffsetMinutes = options.utcOffsetMinutes ?? JST_OFFSET_MINUTES;

  const cells: HeatmapCell[] = [];
  for (let weekday = 0; weekday < WEEKDAYS; weekday += 1) {
    for (let hour = 0; hour < HOURS; hour += 1) {
      cells.push({ weekday, hour, streamCount: 0, liveMinutes: 0 });
    }
  }
  const cellAt = (weekday: number, hour: number): HeatmapCell => cells[weekday * HOURS + hour];

  for (const stream of streams) {
    const instant = new Date(stream.startedAt);
    if (Number.isNaN(instant.getTime())) continue;

    // Shift into the target timezone, then read UTC fields (runner-tz-independent).
    const shifted = new Date(instant.getTime() + utcOffsetMinutes * MS_PER_MINUTE);
    const weekday = (shifted.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
    const hour = shifted.getUTCHours();

    const cell = cellAt(weekday, hour);
    cell.streamCount += 1;
    cell.liveMinutes += Math.max(0, stream.durationMin);
  }

  let maxStreamCount = 0;
  let maxLiveMinutes = 0;
  for (const cell of cells) {
    if (cell.streamCount > maxStreamCount) maxStreamCount = cell.streamCount;
    if (cell.liveMinutes > maxLiveMinutes) maxLiveMinutes = cell.liveMinutes;
  }

  return { cells, maxStreamCount, maxLiveMinutes, utcOffsetMinutes };
}

export interface HeatmapSummary {
  /** Streams per weekday, Monday first. */
  weekdayTotals: number[];
  /** The weekday with the most streams. Null when there are none. Ties: the earlier day. */
  busiestWeekday: number | null;
  /**
   * The hour that is the busiest on every weekday, when it is the same one. Null when
   * it differs, when some weekday has no streams, or when some weekday's busiest hour is
   * tied with another hour (then no single hour is its busiest).
   */
  sameBusiestHour: number | null;
  /** The cell with the most streams. Null when there are none. Ties: the earlier cell. */
  busiestCell: HeatmapCell | null;
}

/**
 * What the heatmap's headline says (#419): the busiest weekday, and either the hour
 * that is busiest on every day or, when the days differ, the busiest cell. Read from
 * the grid, never written by hand.
 */
export function summarizeHeatmap(heatmap: ActivityHeatmap): HeatmapSummary {
  const weekdayTotals = Array.from({ length: WEEKDAYS }, () => 0);
  const busiestHours: (number | null)[] = Array.from({ length: WEEKDAYS }, () => null);
  const busiestCounts = Array.from({ length: WEEKDAYS }, () => 0);
  const tied = Array.from({ length: WEEKDAYS }, () => false);
  let busiestCell: HeatmapCell | null = null;

  for (const cell of heatmap.cells) {
    weekdayTotals[cell.weekday] += cell.streamCount;
    if (cell.streamCount > busiestCounts[cell.weekday]) {
      busiestCounts[cell.weekday] = cell.streamCount;
      busiestHours[cell.weekday] = cell.hour;
      tied[cell.weekday] = false;
    } else if (cell.streamCount > 0 && cell.streamCount === busiestCounts[cell.weekday]) {
      tied[cell.weekday] = true;
    }
    if (cell.streamCount > 0 && (!busiestCell || cell.streamCount > busiestCell.streamCount)) {
      busiestCell = cell;
    }
  }

  let busiestWeekday: number | null = null;
  for (let weekday = 0; weekday < WEEKDAYS; weekday += 1) {
    const total = weekdayTotals[weekday];
    if (total > 0 && (busiestWeekday === null || total > weekdayTotals[busiestWeekday])) {
      busiestWeekday = weekday;
    }
  }

  const [first] = busiestHours;
  const sameBusiestHour =
    first !== null && busiestHours.every((hour, weekday) => hour === first && !tied[weekday])
      ? first
      : null;

  return { weekdayTotals, busiestWeekday, sameBusiestHour, busiestCell };
}
