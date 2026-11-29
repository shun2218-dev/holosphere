/**
 * Picks the songs and pictures for the home page, from the current catalog so
 * the counts agree with each song's own page.
 *
 * Songs are ordered by how many talents sang or danced them, then by how many
 * videos they have. One group posting a song many times therefore doesn't
 * outrank a song that spread across the roster. Only songs are ordered: within
 * a song, talents appear in posting order, never by views.
 */

import { isShorts, type MusicVideo, songTagsOf } from '../video/music';
import { collectSongHub } from './song-hub';
import { songKeyFromTag } from './song-key';
import { chronoCompare } from './song-lineage';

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
 * One picture per talent. Vertical pictures fill the frame best, so they are
 * chosen first and landscape ones only fill the remaining places. The chosen
 * pictures are then shown in posting order.
 */
export function pickSongArt(
  videos: readonly MusicVideo[],
  count: number = STAGE_ART_COUNT,
): StageArt[] {
  const ordered = [...videos].sort(chronoCompare);
  const chosen = new Map<string, MusicVideo>();
  for (const vertical of [true, false]) {
    for (const video of ordered) {
      if (chosen.size === count) break;
      if (isShorts(video) === vertical && !chosen.has(video.hostId)) {
        chosen.set(video.hostId, video);
      }
    }
  }
  return [...chosen.values()].sort(chronoCompare).map((video) => ({
    videoId: video.id,
    hostId: video.hostId,
    vertical: isShorts(video),
  }));
}

/** The songs the most talents have performed. Needs at least two talents. */
export function buildStageSongs(
  videos: readonly MusicVideo[],
  stoplist: ReadonlySet<string>,
  limit: number,
): StageSong[] {
  const groups = new Map<string, { videos: Set<string>; talents: Set<string> }>();
  for (const video of videos) {
    for (const tag of songTagsOf(video, stoplist)) {
      const key = songKeyFromTag(tag);
      if (key === '') continue;
      let group = groups.get(key);
      if (!group) {
        group = { videos: new Set(), talents: new Set() };
        groups.set(key, group);
      }
      group.videos.add(video.id);
      group.talents.add(video.hostId);
      for (const id of video.participantIds) group.talents.add(id);
    }
  }

  return [...groups]
    .filter(([, group]) => group.talents.size >= 2)
    .sort(
      ([keyA, a], [keyB, b]) =>
        b.talents.size - a.talents.size || b.videos.size - a.videos.size || (keyA < keyB ? -1 : 1),
    )
    .slice(0, limit)
    .flatMap(([songKey, group]) => {
      const hub = collectSongHub(videos, stoplist, songKey);
      if (!hub) return [];
      return [
        {
          songKey,
          displayName: hub.displayName,
          videoCount: group.videos.size,
          talentCount: hub.talentCount,
          art: pickSongArt([...hub.originals, ...hub.covers]),
        },
      ];
    });
}
