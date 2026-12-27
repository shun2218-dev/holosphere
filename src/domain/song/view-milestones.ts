/**
 * The round view counts a video is cheered towards (大台), and the only definition of
 * them (#538): the next milestone, the badges and the nightly predictions all use it.
 *
 * 10万, 50万, 100万, then every 100万 up to 1,000万, every 1,000万 up to 1億, and every
 * 5,000万 from there. There is no top, so they are worked out, never listed. The notes
 * on the talent and song pages say the same in words: change them together.
 *
 * Exact only for safe integers (`Number.isSafeInteger`), far above any real view count.
 */

/** Between two of these starts, milestones are `step` apart. Highest first. */
const BANDS = [
  { from: 100_000_000, step: 50_000_000 },
  { from: 10_000_000, step: 10_000_000 },
  { from: 1_000_000, step: 1_000_000 },
  { from: 500_000, step: 500_000 },
  { from: 100_000, step: 400_000 },
  { from: 0, step: 100_000 },
] as const;

/** From this share of the way there, a song is close: its line takes the accent. */
export const NEAR_MILESTONE = 0.9;

/**
 * The smallest milestone the activity view's board lists (#542). 10万 and 50万 are reached so
 * often that they filled it. Only for that board: the talent pages still show every milestone.
 */
export const MIN_TARGET_MILESTONE = 1_000_000;

export interface NextViewMilestone {
  /** The next round number above the views. */
  target: number;
  /** Views still to go: always above 0. */
  remaining: number;
  /** 0–1: how far from the previous round number (or 0) to `target`. */
  progress: number;
  /** At least {@link NEAR_MILESTONE} of the way. */
  near: boolean;
}

/** The milestone at or below `views` (0 when there is none yet), and the one above it. */
function milestonesAround(views: number): { reached: number; next: number } {
  const counted = Math.max(0, views);
  const { from, step } = BANDS.find((band) => counted >= band.from) ?? BANDS[BANDS.length - 1];
  const reached = from + Math.floor((counted - from) / step) * step;
  return { reached, next: reached + step };
}

/** Null only for a hidden count. */
export function nextViewMilestone(views: number | null): NextViewMilestone | null {
  if (views === null || !Number.isFinite(views)) return null;
  const { reached, next } = milestonesAround(views);
  const progress = Math.max(0, (views - reached) / (next - reached));
  return { target: next, remaining: next - views, progress, near: progress >= NEAR_MILESTONE };
}

/**
 * Whether a saved countdown is one this code would make. The nightly job's row can be older
 * than the milestones, and its estimate only fits the target it was made for.
 */
export function isCurrentTarget(target: number, views: number): boolean {
  return target >= MIN_TARGET_MILESTONE && nextViewMilestone(views)?.target === target;
}

/** The highest milestone reached. Null for a hidden count, or below the first one. */
export function reachedViewMilestone(views: number | null): number | null {
  if (views === null || !Number.isFinite(views)) return null;
  return milestonesAround(views).reached || null;
}
