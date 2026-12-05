/**
 * Views a talent's own channel gained, week by week (#386).
 *
 * The input is the cumulative, talent-wide view total from `getTalentGrowth`
 * (one point per UTC day, only the talent's hosted videos). A cumulative line is
 * almost flat to the eye, so the talent page shows how much it grew each week
 * instead.
 *
 * - **Gaps.** A day with no point, or a point whose views are unknown, keeps the
 *   previous known total: no reading means no change we can see, never a drop.
 *   The rollup gives every day the metrics sweep ran a point, even when no count
 *   changed (#393), so a missing day means the sweep did not run that day.
 * - **Weeks with no record (#395).** When the total at a week's start or end is carried
 *   from a reading more than {@link STALE_DAYS} days older, the week's gain is unknown:
 *   whatever grew during the gap lands on the first week after it, which would look
 *   like a surge. Such a week has `views: null` (drawn as 記録なし). The headline
 *   total still counts everything from the first to the last reading.
 * - **Never negative.** The total can fall (a video is deleted or made private).
 *   A week whose total fell counts as 0, not as "minus" views.
 * - **Whole weeks.** Weeks end on the latest day and go back 7 days at a time. Days
 *   before the oldest whole week are left out of `weeks`, so a short first week
 *   never looks like a slump. With less than 7 days of data there is one short week.
 * - **Bars that add up (#432).** `segments` is what the talent page draws: the days
 *   before the oldest whole week as a narrower bar of their own, then the weeks, with
 *   each run of weeks without a record merged into one bar. A run's gain is known even
 *   though its weeks' are not: it starts and ends on a record, so it is the difference
 *   between them. So the bars add up to `total` (unless the total fell somewhere, which
 *   counts as 0 in its bar; `addsUp` says which).
 * - **UTC days.** Dates are the series' UTC days. The metrics sweep runs at a time
 *   when the UTC date and the Japan date are the same, so they read as Japan dates.
 * - Pure and deterministic: no clock, no I/O.
 */

import type { GrowthPoint } from './growth';

/** One bar: the views gained from the total on `start` to the total on `end`. */
export interface WeeklyViewGain {
  /** The last day before this week (`YYYY-MM-DD`, UTC): the total it starts from. */
  start: string;
  /** The last day of this week (`YYYY-MM-DD`, UTC). */
  end: string;
  /** 7 for a whole week; fewer for the one short week of a series under 7 days. */
  days: number;
  /**
   * Views gained over the week; never negative. `null` when the total at `start` or
   * `end` is carried from a reading more than {@link STALE_DAYS} days older (記録なし).
   */
  views: number | null;
}

export interface ViewGains {
  /** The first day with a known total (`YYYY-MM-DD`). */
  from: string;
  /** The latest day with a known total (`YYYY-MM-DD`). */
  to: string;
  /** Days from `from` to `to`. */
  days: number;
  /** Views gained from `from` to `to`; never negative. */
  total: number;
  /** Oldest week first. */
  weeks: WeeklyViewGain[];
  /** The bars, oldest first. They cover `from` to `to` without a gap or overlap. */
  segments: ViewSegment[];
  /** True when the segments' views add up to `total`. */
  addsUp: boolean;
}

/** One bar on the talent page: a whole week, the days before them, or a run without records. */
export interface ViewSegment {
  /** The last day before this bar (`YYYY-MM-DD`, UTC). */
  start: string;
  /** The last day of this bar. */
  end: string;
  days: number;
  /** Views gained over the bar; never negative. Known for every bar (see the module comment). */
  views: number;
  /**
   * False for a run of weeks (or the first days) without a record: what each week in it
   * gained is unknown, only the run's total.
   */
  recorded: boolean;
  /** `week` is one whole week, `lead` the days before the oldest one, `gap` a run without records. */
  kind: 'week' | 'lead' | 'gap';
}

const MS_PER_DAY = 86_400_000;
const WEEK = 7;
/** A total carried from a reading older than this many days is not a record of that day. */
export const STALE_DAYS = 3;

const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / MS_PER_DAY);
const dayString = (n: number) => new Date(n * MS_PER_DAY).toISOString().slice(0, 10);

/**
 * The weekly view gains of a growth series, or `null` when fewer than two days
 * have a known total (nothing can be said about growth then).
 */
export function buildViewGains(points: readonly GrowthPoint[]): ViewGains | null {
  const known = points
    .filter((point): point is GrowthPoint & { views: number } => point.views !== null)
    .map((point) => ({ day: dayNumber(point.date), views: point.views }))
    .filter((point) => Number.isFinite(point.day))
    .sort((a, b) => a.day - b.day);
  if (known.length < 2) return null;

  const first = known[0].day;
  const last = known[known.length - 1].day;
  if (last === first) return null;

  // The total on every day from `first` to `last`, carried forward over gaps, and the
  // day of the reading it was carried from.
  const totals: number[] = [];
  const readOn: number[] = [];
  let next = 0;
  let current = known[0].views;
  let currentDay = first;
  for (let day = first; day <= last; day++) {
    while (next < known.length && known[next].day === day) {
      current = known[next].views;
      currentDay = day;
      next++;
    }
    totals.push(current);
    readOn.push(currentDay);
  }
  const totalOn = (day: number) => totals[day - first];
  const isStale = (day: number) => day - readOn[day - first] > STALE_DAYS;
  const gain = (from: number, to: number) => Math.max(0, totalOn(to) - totalOn(from));
  const weekGain = (from: number, to: number) =>
    isStale(from) || isStale(to) ? null : gain(from, to);

  const span = last - first;
  const weeks: WeeklyViewGain[] = [];
  // Every bar as [from, to, recorded, kind] in day numbers, before runs are merged.
  const raw: { from: number; to: number; recorded: boolean; kind: ViewSegment['kind'] }[] = [];
  if (span < WEEK) {
    weeks.push({
      start: dayString(first),
      end: dayString(last),
      days: span,
      views: weekGain(first, last),
    });
    raw.push({ from: first, to: last, recorded: weeks[0].views !== null, kind: 'week' });
  } else {
    const leadEnd = last - Math.floor(span / WEEK) * WEEK;
    if (leadEnd > first) {
      raw.push({
        from: first,
        to: leadEnd,
        recorded: weekGain(first, leadEnd) !== null,
        kind: 'lead',
      });
    }
    for (let end = last; end - WEEK >= first; end -= WEEK) {
      weeks.push({
        start: dayString(end - WEEK),
        end: dayString(end),
        days: WEEK,
        views: weekGain(end - WEEK, end),
      });
    }
    weeks.reverse();
    for (const week of weeks) {
      const to = dayNumber(week.end);
      raw.push({ from: to - WEEK, to, recorded: week.views !== null, kind: 'week' });
    }
  }

  // Merge each run of bars without a record into one: its gain runs between two records.
  const segments: ViewSegment[] = [];
  for (const bar of raw) {
    const previous = segments[segments.length - 1];
    if (!bar.recorded && previous && !previous.recorded) {
      const from = dayNumber(previous.start);
      previous.end = dayString(bar.to);
      previous.days = bar.to - from;
      previous.views = gain(from, bar.to);
      continue;
    }
    segments.push({
      start: dayString(bar.from),
      end: dayString(bar.to),
      days: bar.to - bar.from,
      views: gain(bar.from, bar.to),
      recorded: bar.recorded,
      kind: bar.recorded ? bar.kind : 'gap',
    });
  }
  const total = gain(first, last);

  return {
    from: dayString(first),
    to: dayString(last),
    days: span,
    total,
    weeks,
    segments,
    addsUp: segments.reduce((sum, segment) => sum + segment.views, 0) === total,
  };
}

/** A month label under the segment bars, placed by day. */
export interface AxisTick {
  /** `YYYY-MM`. */
  month: string;
  /** 0–1 across the chart: where the month starts between `from` and `to`. */
  left: number;
}

/** Labels within this share of either end would run into the end dates. */
const AXIS_EDGE = 0.12;

/**
 * The months that start between `from` and `to`, placed where they start, for the
 * talent page's bars (`segments`, which are as wide as their days). The ends of the
 * chart carry their own dates, so a month starting close to either end is left out.
 */
export function axisTicks(gains: Pick<ViewGains, 'from' | 'to' | 'days'>): AxisTick[] {
  if (gains.days <= 0) return [];
  const from = dayNumber(gains.from);
  const ticks: AxisTick[] = [];
  const cursor = new Date(`${gains.from.slice(0, 7)}-01T00:00:00Z`);
  for (;;) {
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    const day = Math.round(cursor.getTime() / MS_PER_DAY);
    const left = (day - from) / gains.days;
    if (left >= 1) break;
    if (left >= AXIS_EDGE && left <= 1 - AXIS_EDGE) {
      ticks.push({ month: cursor.toISOString().slice(0, 7), left });
    }
  }
  return ticks;
}

/**
 * The first UTC day in the chart with a known total (`YYYY-MM-DD`), or `null` with
 * none (#427). Only the chart's window: an earlier reading may be outside it, so this
 * is never "when recording began".
 */
export function firstReadingDay(points: readonly GrowthPoint[]): string | null {
  let first: string | null = null;
  for (const point of points) {
    if (point.views === null) continue;
    if (first === null || point.date < first) first = point.date;
  }
  return first;
}

/**
 * The moment to date a chart day by, in Japan time (#427). A day is a UTC bucket;
 * when `capturedAt` (the latest reading, full precision) falls on that UTC day, it is
 * the reading itself, so its Japan date is the one to show — the same as the page's
 * 「再生数は…に更新」. Otherwise the start of the UTC day.
 */
export function readingInstant(day: string, capturedAt: string | null | undefined): string {
  if (capturedAt && Number.isFinite(Date.parse(capturedAt))) {
    const iso = new Date(capturedAt).toISOString();
    if (iso.slice(0, 10) === day) return iso;
  }
  return `${day}T00:00:00.000Z`;
}
