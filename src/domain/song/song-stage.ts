/**
 * Picks the songs and pictures for the home page, from the current catalog so
 * the counts agree with each song's own page.
 *
 * Songs are ordered by how many talents sang or danced them, then by how many
 * videos they have. One group posting a song many times therefore doesn't
 * outrank a song that spread across the roster. Only songs are ordered: within
 * a song, talents appear in posting order, never by views.
 */

import { isShorts, type MusicVideo } from '../video/music';
import { collectSongHub } from './song-hub';
import { chronoCompare } from './song-lineage';
import { type CanonicalTag, songsOf } from './song-tags';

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
  canonicalTag: CanonicalTag,
): StageSong[] {
  const groups = new Map<string, { videos: MusicVideo[]; talents: Set<string> }>();
  for (const video of videos) {
    for (const key of songsOf(video, stoplist, canonicalTag).keys()) {
      let group = groups.get(key);
      if (!group) {
        group = { videos: [], talents: new Set() };
        groups.set(key, group);
      }
      group.videos.push(video);
      group.talents.add(video.hostId);
      for (const id of video.participantIds) group.talents.add(id);
    }
  }

  return [...groups]
    .filter(([, group]) => group.talents.size >= 2)
    .sort(
      ([keyA, a], [keyB, b]) =>
        b.talents.size - a.talents.size ||
        b.videos.length - a.videos.length ||
        (keyA < keyB ? -1 : 1),
    )
    .slice(0, limit)
    .flatMap(([songKey, group]) => {
      const hub = collectSongHub(group.videos, stoplist, songKey, canonicalTag);
      if (!hub) return [];
      return [
        {
          songKey,
          displayName: hub.displayName,
          videoCount: group.videos.length,
          talentCount: hub.talentCount,
          art: pickSongArt([...hub.originals, ...hub.covers]),
        },
      ];
    });
}
