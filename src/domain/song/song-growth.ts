/**
 * 「この7日」 and 「いまの伸びなら約○日」 for one song (#432). The gain comes from the nightly
 * `music_video_gains` rollup; the next round number from `view-milestones.ts`. Pure.
 */

import { type NextViewMilestone, nextViewMilestone } from './view-milestones';

/** The days 「この7日」 covers. The nightly job counts over the same window. */
export const GAIN_WINDOW_DAYS = 7;

/** Past this many days an estimate says nothing useful, so none is shown. */
export const MAX_ETA_DAYS = 365;

/**
 * Whole days until a song reaches `milestone` at the rate of its last 7 days, rounded up.
 * Null with no gain to go by, no growth, past {@link MAX_ETA_DAYS}, or for a song that
 * isn't close yet: the estimate is only shown on songs near their next round number.
 */
export function milestoneEtaDays(
  milestone: NextViewMilestone | null,
  gain: number | null | undefined,
): number | null {
  if (milestone === null || !milestone.near) return null;
  if (gain === null || gain === undefined || !Number.isFinite(gain) || gain <= 0) return null;
  const days = Math.ceil(milestone.remaining / (gain / GAIN_WINDOW_DAYS));
  return days <= MAX_ETA_DAYS ? Math.max(1, days) : null;
}

/** A song's gain, next round number and estimate, as one. */
export interface SongGrowth {
  /** Views in the last 7 days; null when there is no record 7 days ago (「—」). */
  gain: number | null;
  milestone: NextViewMilestone | null;
  etaDays: number | null;
}

export function songGrowth(
  views: number | null,
  gains: Readonly<Record<string, number>>,
  videoId: string,
): SongGrowth {
  const milestone = nextViewMilestone(views);
  const gain = Object.hasOwn(gains, videoId) ? gains[videoId] : null;
  return { gain, milestone, etaDays: milestoneEtaDays(milestone, gain) };
}
