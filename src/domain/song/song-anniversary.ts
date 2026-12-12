/**
 * Anniversary / view-milestone badges (epic #153, issue #175) — the pure,
 * deterministic "worth celebrating" markers a song card can wear. Like every
 * other `src/domain/` builder it is framework-free: no DOM, no I/O, and — the
 * rule that makes it testable — **no wall-clock**. The reference "today" is
 * always passed in as `now`, so the same inputs always yield the same badges.
 *
 * Two celebration kinds, and neither ranks or compares anything (no-shaming):
 *
 *   - **Post anniversary.** Lights on the exact calendar day a video turns N
 *     years old (N ≥ 1) — the day before and the day after stay dark. The
 *     comparison is by the **Japan** calendar, matching the date the card
 *     shows (`formatMusicDate`, #309). A Feb-29 upload therefore only
 *     celebrates on leap years; that is deliberate and pinned by tests rather
 *     than silently shifted to Feb-28/Mar-1.
 *   - **View milestone.** The single **highest** round view threshold a video
 *     has crossed (100K, 500K, 1M, …) — a permanent achievement, not a "just
 *     crossed" pulse. A hidden (`null`) view count earns no badge — an unknown
 *     count is never treated as zero (hard gate G8).
 */

import { japanCalendar } from '../japan-year';
import type { MusicVideo } from '../video/music';

/**
 * Round view-count thresholds, ascending. A video wears the badge for the
 * largest threshold it has reached. Chosen as the culturally legible YouTube
 * milestones (100K / 500K / 1M / …) rather than the game-stream count vocabulary
 * in `_milestones.ts`, which counts streams, not views.
 */
export const VIEW_MILESTONE_THRESHOLDS: readonly number[] = [
  100_000, 500_000, 1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000,
];

/** A single celebration marker a card can render. */
export type AnniversaryBadge =
  | { kind: 'anniversary'; years: number }
  | { kind: 'view_milestone'; threshold: number };

/** `MM-DD` of a Japan calendar date (`japanCalendar`) — the day an anniversary matches on. */
const monthDay = (date: Date): string => {
  const month = `${date.getUTCMonth() + 1}`.padStart(2, '0');
  const day = `${date.getUTCDate()}`.padStart(2, '0');
  return `${month}-${day}`;
};

/**
 * The post-anniversary badge for `startedAt` relative to `now`, or `null`. The
 * badge lights only on the exact day, in Japan, the video turns N ≥ 1 years
 * old.
 */
export function anniversaryBadgeOf(startedAt: string, now: Date): AnniversaryBadge | null {
  const started = japanCalendar(Date.parse(startedAt));
  if (Number.isNaN(started.getTime())) return null;
  const today = japanCalendar(now.getTime());

  const years = today.getUTCFullYear() - started.getUTCFullYear();
  if (years < 1) return null;
  if (monthDay(started) !== monthDay(today)) return null;
  return { kind: 'anniversary', years };
}

/** The largest reached view threshold, or `null` for hidden/below-smallest counts. */
export function viewMilestoneBadgeOf(viewCount: number | null): AnniversaryBadge | null {
  if (viewCount === null) return null;
  let reached: number | null = null;
  for (const threshold of VIEW_MILESTONE_THRESHOLDS) {
    if (viewCount >= threshold) reached = threshold;
    else break;
  }
  return reached === null ? null : { kind: 'view_milestone', threshold: reached };
}

/**
 * Every celebration badge a video has earned as of `now`, anniversary first
 * (the time-sensitive, "today only" marker) then the view milestone. Returns an
 * empty array when the video has nothing to celebrate — the component renders
 * nothing in that case.
 */
export function anniversaryBadges(
  video: Pick<MusicVideo, 'startedAt' | 'viewCount'>,
  now: Date,
): AnniversaryBadge[] {
  const badges: AnniversaryBadge[] = [];
  const anniversary = anniversaryBadgeOf(video.startedAt, now);
  if (anniversary) badges.push(anniversary);
  const milestone = viewMilestoneBadgeOf(video.viewCount);
  if (milestone) badges.push(milestone);
  return badges;
}
