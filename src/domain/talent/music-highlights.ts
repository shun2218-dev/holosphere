/**
 * The songs and pictures on a talent's page. Everything is picked from their own
 * videos; the only ordering by views is among their own songs.
 */

import { buildOshiTop } from '../song/oshi-song-top';
import {
  filterMusicItems,
  isDance,
  isShorts,
  type MusicFilter,
  type MusicVideo,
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
  /** Newest first, only from their own channel. */
  art: { videoId: string; vertical: boolean }[];
}

const TOP = 3;
const ORIGINALS = 4;
const VERTICAL_ART = 2;

/** Their music page's views, the default first, then each adding what it leaves out. */
const SONG_VIEWS: readonly MusicFilter[] = [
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
  // No search text or branch here, so the roster isn't needed.
  const songs = filterMusicItems(newest, {}, []).filter((video) => !isDance(video));

  // Two vertical pictures, or one landscape. Never both: they don't line up.
  const own = newest.filter((video) => video.hostId === talentId);
  const vertical = own.filter(isShorts).slice(0, VERTICAL_ART);
  const art = vertical.length > 0 ? vertical : own.slice(0, 1);

  return {
    songsFilter:
      SONG_VIEWS.find((view) =>
        filterMusicItems(videos, view, []).some((video) => !isDance(video)),
      ) ?? null,
    top: buildOshiTop(songs, TOP)
      .filter((row) => row.rank !== null)
      .map((row) => pick(row.video)),
    originals: songs
      .filter((video) => musicKindOf(video.tags) === 'original')
      .slice(0, ORIGINALS)
      .map(pick),
    art: art.map((video) => ({ videoId: video.id, vertical: isShorts(video) })),
  };
}
