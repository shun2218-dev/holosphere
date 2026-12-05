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
 * One song's 「この7日」: the views gained, and the days that really took. The base is the
 * last reading on or before the day 7 days ago, so the span is about 6 to 7+ days, not 7.
 */
export interface SongGain {
  views: number;
  /** `to_at − from_at`, in days (fractional). */
  days: number;
}

/** Gains by video id. A video with none (no record 7 days ago) is missing: 「—」. */
export type SongGains = Readonly<Record<string, SongGain>>;

/**
 * Whole days until a song reaches `milestone` at its recent rate (views gained over the days
 * they really took), rounded up. Null with no gain to go by, no growth, past
 * {@link MAX_ETA_DAYS}, or for a song that isn't close yet: the estimate is only shown on
 * songs near their next round number.
 */
export function milestoneEtaDays(
  milestone: NextViewMilestone | null,
  gain: SongGain | null | undefined,
): number | null {
  if (milestone === null || !milestone.near || !gain) return null;
  const { views, days } = gain;
  if (!Number.isFinite(views) || views <= 0 || !Number.isFinite(days) || days <= 0) return null;
  const eta = Math.ceil(milestone.remaining / (views / days));
  return eta <= MAX_ETA_DAYS ? Math.max(1, eta) : null;
}

/** A song's gain, next round number and estimate, as one. */
export interface SongGrowth {
  /** Views in the last 7 days; null when there is no record 7 days ago (「—」). */
  gain: number | null;
  milestone: NextViewMilestone | null;
  etaDays: number | null;
}

/** The views a song gained, or null without a record (`Object.hasOwn`: never a prototype key). */
export function gainOf(gains: SongGains, videoId: string): number | null {
  return Object.hasOwn(gains, videoId) ? gains[videoId].views : null;
}

export function songGrowth(views: number | null, gains: SongGains, videoId: string): SongGrowth {
  const milestone = nextViewMilestone(views);
  const gain = Object.hasOwn(gains, videoId) ? gains[videoId] : null;
  return { gain: gain?.views ?? null, milestone, etaDays: milestoneEtaDays(milestone, gain) };
}
