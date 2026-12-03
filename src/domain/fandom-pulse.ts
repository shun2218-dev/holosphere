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
/** How far from exactly a week the earlier reading may be. */
const WEEK_TOLERANCE_DAYS = 1;

export interface PulseSummary {
  latest: FandomPulsePoint;
  /** The reading closest to a week before `latest`, within a day of it. Null when there is none. */
  weekEarlier: FandomPulsePoint | null;
  /** `latest / weekEarlier - 1`. Null without `weekEarlier`, or when it was 0. */
  change: number | null;
}

/** Null when there are no readings. */
export function summarizePulse(points: readonly FandomPulsePoint[]): PulseSummary | null {
  const latest = points.at(-1);
  if (!latest) return null;
  const latestTime = Date.parse(latest.capturedAt);
  const target = latestTime - WEEK_DAYS * MS_PER_DAY;

  let weekEarlier: FandomPulsePoint | null = null;
  let bestGap = WEEK_TOLERANCE_DAYS * MS_PER_DAY;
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
    weekEarlier && weekEarlier.viewsPerDay > 0
      ? latest.viewsPerDay / weekEarlier.viewsPerDay - 1
      : null;
  return { latest, weekEarlier, change };
}
