/**
 * The round view counts a song is cheered towards (大台). A song's next one is the
 * first above its views; the progress runs from the one before it. Nothing past
 * the top rung: a song beyond 2億 has nothing left to chase here.
 */

export const VIEW_MILESTONES: readonly number[] = [
  100_000, 500_000, 1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000, 200_000_000,
];

/** From this share of the way there, a song is close: its line takes the accent. */
export const NEAR_MILESTONE = 0.9;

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

/** Null for a hidden count, or past the top rung. */
export function nextViewMilestone(views: number | null): NextViewMilestone | null {
  if (views === null || !Number.isFinite(views)) return null;
  const index = VIEW_MILESTONES.findIndex((milestone) => milestone > views);
  if (index === -1) return null;
  const target = VIEW_MILESTONES[index];
  const previous = index > 0 ? VIEW_MILESTONES[index - 1] : 0;
  const progress = Math.min(1, Math.max(0, (views - previous) / (target - previous)));
  return { target, remaining: target - views, progress, near: progress >= NEAR_MILESTONE };
}
