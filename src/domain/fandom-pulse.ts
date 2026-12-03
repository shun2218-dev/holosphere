/**
 * The headline of 「全体の再生の増え方」 on the activity view (#419): the latest
 * reading and, only when there is one about a week before it, how much it changed.
 *
 * Pure. The points are the `fandom_pulse` snapshot's, ascending by time; their number
 * and spacing are whatever the nightly job kept, so nothing here assumes either.
 */
import type { FandomPulsePoint } from './analytics';

const MS_PER_DAY = 86_400_000;

/** A week before the latest reading. */
const WEEK_DAYS = 7;
/**
 * How far from exactly a week the earlier reading may be. Readings are taken at 00:00
 * and 12:00 UTC, and the two halves of the day differ a lot, so only the same sweep a
 * week earlier may be compared: a few hours absorbs a late sweep, never the other half.
 */
const WEEK_TOLERANCE_HOURS = 3;
const MS_PER_HOUR = 3_600_000;
/**
 * The most the two readings' numbers of videos may differ by and still be compared.
 * The metrics job also writes a sweep that stopped part way (#412); its total covers
 * fewer videos, and comparing it would show the missing videos as a drop.
 */
const MAX_CONTRIBUTOR_DIFFERENCE = 0.1;

/** Whether two readings counted close enough to the same videos to be compared. */
function sameCoverage(a: FandomPulsePoint, b: FandomPulsePoint): boolean {
  const larger = Math.max(a.contributors, b.contributors);
  if (larger <= 0) return false;
  return Math.abs(a.contributors - b.contributors) / larger <= MAX_CONTRIBUTOR_DIFFERENCE;
}

export interface PulseSummary {
  latest: FandomPulsePoint;
  /** The reading closest to a week before `latest`, within a few hours of it. Null when there is none. */
  weekEarlier: FandomPulsePoint | null;
  /**
   * `latest / weekEarlier - 1`. Null without `weekEarlier`, when it was 0, or when the
   * two readings' numbers of videos differ by more than 10% (a partial sweep).
   */
  change: number | null;
}

/** Null when there are no readings. */
export function summarizePulse(points: readonly FandomPulsePoint[]): PulseSummary | null {
  const latest = points.at(-1);
  if (!latest) return null;
  const latestTime = Date.parse(latest.capturedAt);
  const target = latestTime - WEEK_DAYS * MS_PER_DAY;

  let weekEarlier: FandomPulsePoint | null = null;
  let bestGap = WEEK_TOLERANCE_HOURS * MS_PER_HOUR;
  for (const point of points) {
    const time = Date.parse(point.capturedAt);
    if (Number.isNaN(time) || time >= latestTime) continue;
    const gap = Math.abs(time - target);
    if (gap <= bestGap) {
      bestGap = gap;
      weekEarlier = point;
    }
  }

  const change =
    weekEarlier && weekEarlier.viewsPerDay > 0 && sameCoverage(latest, weekEarlier)
      ? latest.viewsPerDay / weekEarlier.viewsPerDay - 1
      : null;
  return { latest, weekEarlier, change };
}

/** One bar, placed by its reading's time. Percentages of the chart's width and height. */
export interface PulseBar {
  point: FandomPulsePoint;
  left: number;
  width: number;
  height: number;
}

export interface PulseLayout {
  bars: PulseBar[];
  /** Stretches with no reading, much longer than the usual spacing: drawn as a dashed line. */
  gaps: { left: number; width: number }[];
  /** Readings to label with their date: the first, the last, and the first after each gap. */
  labels: { left: number; capturedAt: string }[];
}

/** A stretch this many times the usual spacing between readings is a gap. */
const GAP_FACTOR = 2.5;
/** Labels closer than this (percent of the width) would overlap, so the later one is dropped. */
const LABEL_MIN_DISTANCE = 18;

/**
 * Place the bars on a time axis (#419 review). The readings are not evenly spaced: in
 * production they once ran from 23 October to 3 December with long stretches between
 * them, and even spacing would have hidden that. So each bar sits at its reading's
 * time, a long stretch without readings shows as a dashed line, and the reading after
 * it gets its date. Bars are as wide as the closest two readings allow.
 */
export function layoutPulse(points: readonly FandomPulsePoint[]): PulseLayout {
  const times = points.map((p) => Date.parse(p.capturedAt));
  if (points.length === 0) return { bars: [], gaps: [], labels: [] };
  const start = times[0];
  const span = (times.at(-1) ?? start) - start;
  const fraction = (time: number) => (span > 0 ? (time - start) / span : 0);

  const steps = times.slice(1).map((time, index) => time - times[index]);
  const sorted = [...steps].sort((a, b) => a - b);
  // The lower median, so a series that is half gaps still has a usual spacing.
  const usual = sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
  const closest = sorted[0] ?? 0;
  const width = span > 0 ? Math.min(4, Math.max(0.4, (closest / span) * 100 * 0.6)) : 4;
  const leftOf = (time: number) => fraction(time) * (100 - width);

  const max = Math.max(...points.map((p) => p.viewsPerDay));
  const bars = points.map((point, index) => ({
    point,
    left: leftOf(times[index]),
    width,
    // A reading of 0 has no bar; any other is at least a sliver, so it stays visible.
    height: point.viewsPerDay > 0 && max > 0 ? Math.max(1, (point.viewsPerDay / max) * 100) : 0,
  }));

  const gaps: PulseLayout['gaps'] = [];
  const labels: PulseLayout['labels'] = [{ left: 0, capturedAt: points[0].capturedAt }];
  steps.forEach((step, index) => {
    if (usual > 0 && step > usual * GAP_FACTOR) {
      const from = leftOf(times[index]) + width;
      const to = leftOf(times[index + 1]);
      gaps.push({ left: from, width: Math.max(0, to - from) });
      const after = points[index + 1];
      const left = leftOf(times[index + 1]);
      const previous = labels.at(-1)?.left ?? 0;
      if (left - previous >= LABEL_MIN_DISTANCE && 100 - width - left >= LABEL_MIN_DISTANCE) {
        labels.push({ left, capturedAt: after.capturedAt });
      }
    }
  });
  if (points.length > 1) {
    labels.push({ left: 100 - width, capturedAt: points[points.length - 1].capturedAt });
  }
  return { bars, gaps, labels };
}
