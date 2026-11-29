/**
 * Picks the pictures for the songs on the home page. Songs are ordered by how
 * many talents sang or danced them (the query does that). Within a song, talents
 * appear in the order they first posted it, never by views.
 */

import { isShorts, type MusicVideo } from '../video/music';

export interface StageSongInput {
  songKey: string;
  displayName: string;
  videoCount: number;
  talentCount: number;
  videos: readonly { videoId: string; hostId: string; startedAt: string }[];
}

export interface StageArt {
  videoId: string;
  hostId: string;
  /** A Short, so the middle of its thumbnail is a vertical picture. */
  vertical: boolean;
}

export interface StageSong {
  songKey: string;
  displayName: string;
  videoCount: number;
  talentCount: number;
  art: StageArt[];
}

/** How many pictures each song shows. */
export const STAGE_ART_COUNT = 3;

/**
 * One picture per talent, earliest first. Vertical pictures fill the frame best,
 * so they are used first; landscape ones only fill the remaining places.
 */
export function pickSongArt(
  videos: StageSongInput['videos'],
  catalog: ReadonlyMap<string, Pick<MusicVideo, 'tags' | 'durationMin' | 'title'>>,
  count = STAGE_ART_COUNT,
): StageArt[] {
  const known = videos
    .flatMap((ref) => {
      const video = catalog.get(ref.videoId);
      return video ? [{ ...ref, vertical: isShorts(video) }] : [];
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.videoId.localeCompare(b.videoId));

  const art: StageArt[] = [];
  const hosts = new Set<string>();
  for (const vertical of [true, false]) {
    for (const item of known) {
      if (art.length === count) return art;
      if (item.vertical !== vertical || hosts.has(item.hostId)) continue;
      hosts.add(item.hostId);
      art.push({ videoId: item.videoId, hostId: item.hostId, vertical });
    }
  }
  return art;
}

/** Songs with at least one picture, in the order given. */
export function buildStageSongs(
  songs: readonly StageSongInput[],
  catalog: ReadonlyMap<string, Pick<MusicVideo, 'tags' | 'durationMin' | 'title'>>,
): StageSong[] {
  return songs.flatMap((song) => {
    const art = pickSongArt(song.videos, catalog);
    return art.length === 0
      ? []
      : [
          {
            songKey: song.songKey,
            displayName: song.displayName,
            videoCount: song.videoCount,
            talentCount: song.talentCount,
            art,
          },
        ];
  });
}
