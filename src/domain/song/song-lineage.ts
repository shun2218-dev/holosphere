/**
 * Song-lineage builder (epic #153, issue #154) — orders one song's covers into
 * the chronological "who sang it, and how it was passed on" story the song hub
 * tells (hard gate G1: the default sort is chronology, never a ranking).
 *
 *   - **Chronological by default.** Ascending `startedAt`, tie-broken by video
 *     id so equal timestamps stay deterministic (QA edge case 8).
 *   - **Views sort is opt-in only.** Even then the entries carry no rank
 *     numbers — the caller renders cards, never a leaderboard. Null views sort
 *     last (a hidden count is not zero).
 *   - **Pioneer = earliest video**, computed from chronology regardless of the
 *     active sort, so the "first to cover" badge never moves when the user
 *     re-sorts.
 *   - **Year labels** mark where a new calendar year starts in the chrono view
 *     (the timeline's year dividers); the views view carries none — dividers
 *     would imply an ordered axis that sort doesn't have.
 */

import type { MusicVideo } from '../video/music';

export type LineageSort = 'chrono' | 'views';

export interface LineageEntry {
  video: MusicVideo;
  /** True on exactly one entry (the chronologically first) — the 🕊️ badge. */
  isPioneer: boolean;
  /** Set when this entry opens a new calendar year (chrono sort only). */
  yearLabel: number | null;
}

/** The canonical chronological order: ascending `startedAt`, id tie-break. */
export const chronoCompare = (a: MusicVideo, b: MusicVideo): number =>
  a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id);

/** The chronologically first video — the one "first to cover" badge. */
export function pioneerOf(videos: readonly MusicVideo[]): MusicVideo | null {
  let earliest: MusicVideo | null = null;
  for (const video of videos) {
    if (earliest === null || chronoCompare(video, earliest) < 0) earliest = video;
  }
  return earliest;
}

const yearOf = (video: MusicVideo): number => new Date(video.startedAt).getUTCFullYear();

export function buildLineage(
  videos: readonly MusicVideo[],
  sort: LineageSort = 'chrono',
): LineageEntry[] {
  const pioneer = pioneerOf(videos);

  const ordered = [...videos].sort(
    sort === 'chrono'
      ? chronoCompare
      : (a, b) => {
          // Views descending; hidden (null) counts sort after every known count.
          if (a.viewCount === null && b.viewCount === null) return chronoCompare(a, b);
          if (a.viewCount === null) return 1;
          if (b.viewCount === null) return -1;
          return b.viewCount - a.viewCount || chronoCompare(a, b);
        },
  );

  let previousYear: number | null = null;
  return ordered.map((video) => {
    let yearLabel: number | null = null;
    if (sort === 'chrono') {
      const year = yearOf(video);
      if (year !== previousYear) yearLabel = year;
      previousYear = year;
    }
    return { video, isPioneer: video === pioneer, yearLabel };
  });
}
