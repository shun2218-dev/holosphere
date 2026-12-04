/**
 * The songs and pictures on a talent's page. Everything is picked from their own
 * videos; the only ordering by views is among their own songs.
 */

import { buildOshiTop } from '../song/oshi-song-top';
import { nextViewMilestone } from '../song/view-milestones';
import {
  isShorts,
  listSongs,
  type MusicFilter,
  type MusicVideo,
  type MusicView,
  musicKindOf,
} from '../video/music';

export interface HighlightVideo {
  id: string;
  title: string;
  startedAt: string;
  viewCount: number | null;
}

export interface TalentMusicHighlights {
  /**
   * The narrowest view of their music page that lists a song. A dance cover without
   * singing isn't one. Null when no view would list any.
   */
  songsFilter: MusicFilter | null;
  /** Their most viewed songs with a known view count. No Shorts, karaoke or dance covers without singing. */
  top: HighlightVideo[];
  /** Newest first. The same videos are left out. */
  originals: HighlightVideo[];
  /**
   * 「もうすぐ大台」 (#432): songs close to their next round number (`near`), closest first.
   * Songs already in `top` or `originals` are left out, so none is shown twice.
   */
  near: HighlightVideo[];
  /** Newest first, only from their own channel. */
  art: { videoId: string; vertical: boolean }[];
}

const TOP = 3;
const ORIGINALS = 4;
const NEAR = 3;
const VERTICAL_ART = 2;

/** Their music page's views, the default first, then each adding what it leaves out. */
const SONG_VIEWS: readonly MusicView[] = [
  {},
  { shorts: 'include' },
  { karaoke: true },
  { shorts: 'include', karaoke: true },
];

const pick = ({ id, title, startedAt, viewCount }: MusicVideo): HighlightVideo => ({
  id,
  title,
  startedAt,
  viewCount,
});

export function buildMusicHighlights(
  videos: readonly MusicVideo[],
  talentId: string,
): TalentMusicHighlights {
  const newest = [...videos].sort(
    (a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id),
  );
  const songs = listSongs(newest);

  // Two vertical pictures, or one landscape. Never both: they don't line up.
  const own = newest.filter((video) => video.hostId === talentId);
  const vertical = own.filter(isShorts).slice(0, VERTICAL_ART);
  const art = vertical.length > 0 ? vertical : own.slice(0, 1);

  const top = buildOshiTop(songs, TOP)
    .filter((row) => row.rank !== null)
    .map((row) => pick(row.video));
  const originals = songs
    .filter((video) => musicKindOf(video.tags) === 'original')
    .slice(0, ORIGINALS)
    .map(pick);
  const shown = new Set([...top, ...originals].map((video) => video.id));
  const near = songs
    .filter((video) => !shown.has(video.id))
    .flatMap((video) => {
      const milestone = nextViewMilestone(video.viewCount);
      return milestone?.near ? [{ video, progress: milestone.progress }] : [];
    })
    // Closest first; a tie goes to the newer song (`songs` is newest first, and the sort is stable).
    .sort((a, b) => b.progress - a.progress)
    .slice(0, NEAR)
    .map(({ video }) => pick(video));

  return {
    songsFilter: SONG_VIEWS.find((view) => listSongs(videos, view).length > 0) ?? null,
    top,
    originals,
    near,
    art: art.map((video) => ({ videoId: video.id, vertical: isShorts(video) })),
  };
}
