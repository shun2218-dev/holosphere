/**
 * "Oshi's top songs" builder (epic #153, issue #154) — the ONE place in the
 * music pages where rank numbers are allowed (hard gate G2): a talent's most
 * viewed music videos, measured only against their own catalog. Nothing here
 * ever sees another talent's numbers.
 *
 * Null-view videos (a hidden count is not zero) are never ranked — they can
 * pad the tail of the list unranked (`rank: null`, rendered "—") when fewer
 * than `n` ranked rows exist, so a mostly-hidden catalog still shows songs
 * instead of an empty box.
 */

import type { MusicVideo } from '../video/music';

export interface OshiSongRow {
  video: MusicVideo;
  /** 1-based rank among the talent's own videos; null when views are hidden. */
  rank: number | null;
}

export const OSHI_TOP_SIZE = 5;

const chronoCompare = (a: MusicVideo, b: MusicVideo): number =>
  a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id);

/**
 * Rank `videos` (one talent's music catalog, pre-filtered by the caller) by
 * view count, descending. Ties break chronologically (earlier first), keeping
 * the order deterministic. Returns at most `n` rows.
 */
export function buildOshiTop(
  videos: readonly MusicVideo[],
  n: number = OSHI_TOP_SIZE,
): OshiSongRow[] {
  if (n <= 0) return [];

  const known = videos
    .filter((video) => video.viewCount !== null)
    .sort((a, b) => (b.viewCount as number) - (a.viewCount as number) || chronoCompare(a, b));
  const hidden = videos.filter((video) => video.viewCount === null).sort(chronoCompare);

  const rows: OshiSongRow[] = known.slice(0, n).map((video, index) => ({
    video,
    rank: index + 1,
  }));
  for (const video of hidden.slice(0, Math.max(0, n - rows.length))) {
    rows.push({ video, rank: null });
  }
  return rows;
}
