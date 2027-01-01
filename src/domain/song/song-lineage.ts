/**
 * The order of one song's videos (epic #153, issue #154). The default is always
 * posting order (hard gate G1), never a ranking.
 *
 *   - **Posting order** is ascending `startedAt`, with the video id breaking ties.
 *   - **Views order is opt-in only**, and the page shows no rank numbers. Unknown
 *     counts come last (a hidden count is not zero).
 *   - **The first video** is always worked out from posting order, so it doesn't
 *     change when the list is re-sorted.
 */

import type { MusicVideo } from '../video/music';

export type LineageSort = 'chrono' | 'views';

type Dated = Pick<MusicVideo, 'id' | 'startedAt'>;

/** The canonical chronological order: ascending `startedAt`, id tie-break. */
export const chronoCompare = (a: Dated, b: Dated): number =>
  a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id);

/** The chronologically first video. The song page may be about a later one (`pickSongHero`). */
export function pioneerOf<V extends Dated>(videos: readonly V[]): V | null {
  let earliest: V | null = null;
  for (const video of videos) {
    if (earliest === null || chronoCompare(video, earliest) < 0) earliest = video;
  }
  return earliest;
}

export function sortLineage(
  videos: readonly MusicVideo[],
  sort: LineageSort = 'chrono',
): MusicVideo[] {
  return [...videos].sort(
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
}
