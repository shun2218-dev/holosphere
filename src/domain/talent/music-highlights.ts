/**
 * The songs and pictures on a talent's page. Everything is picked from their own
 * videos; the only ordering by views is among their own songs.
 */

import { isOwnVideo } from '@/data/shared-channel';

import { buildOshiTop } from '../song/oshi-song-top';
import { nextViewMilestone } from '../song/view-milestones';
import {
  isDance,
  isShorts,
  listSongs,
  type MusicFilter,
  type MusicVideo,
  type MusicView,
  musicKindOf,
} from '../video/music';
import { musicTabOf } from './talent-music';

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
  /**
   * How many videos each of their music page's singing tabs lists (#427), by that
   * page's own {@link musicTabOf}: songs, Shorts (dance Shorts left out: nobody sings)
   * and karaoke streams.
   */
  singing: SingingCounts;
  /** Their newest karaoke streams (the music page's 歌枠 tab), at most {@link KARAOKE_PREVIEW}. */
  karaoke: KaraokeCard[];
}

export interface SingingCounts {
  songs: number;
  shorts: number;
  karaoke: number;
}

/** A karaoke stream as the 歌 section's card shows it. */
export interface KaraokeCard {
  id: string;
  title: string;
  /** ISO-8601. */
  startedAt: string;
  durationMin: number;
  viewCount: number | null;
}

/** How many karaoke streams the talent page shows for someone with no song yet. */
export const KARAOKE_PREVIEW = 4;

/** Where each video goes, counted the way the music page splits its tabs (#427). */
export function countSinging(videos: readonly MusicVideo[]): {
  singing: SingingCounts;
  karaoke: MusicVideo[];
} {
  const singing: SingingCounts = { songs: 0, shorts: 0, karaoke: 0 };
  const karaoke: MusicVideo[] = [];
  for (const video of videos) {
    const tab = musicTabOf(video);
    if (tab === 'songs') singing.songs += 1;
    else if (tab === 'shorts' && !isDance(video)) singing.shorts += 1;
    else if (tab === 'karaoke') {
      singing.karaoke += 1;
      karaoke.push(video);
    }
  }
  return { singing, karaoke };
}

/** The card's fields only: small enough to cache. */
export const toKaraokeCard = ({
  id,
  title,
  startedAt,
  durationMin,
  viewCount,
}: MusicVideo): KaraokeCard => ({ id, title, startedAt, durationMin, viewCount });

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
  const own = newest.filter((video) => isOwnVideo(video, talentId));
  const vertical = own.filter(isShorts).slice(0, VERTICAL_ART);
  const art = vertical.length > 0 ? vertical : own.slice(0, 1);
  const { singing, karaoke } = countSinging(newest);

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
    singing,
    karaoke: karaoke.slice(0, KARAOKE_PREVIEW).map(toKaraokeCard),
  };
}
