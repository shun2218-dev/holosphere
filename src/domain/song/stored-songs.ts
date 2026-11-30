/**
 * Corrects songs the nightly job stored under an alternate spelling, so that
 * pages show the right songs before the job next runs (#308). Rows whose keys
 * are all current come back unchanged.
 */

import type { MusicVideo } from '../video/music';
import { collectSongHub } from './song-hub';
import { videosOfSongs } from './song-search';
import { type CanonicalTag, songOf } from './song-tags';

export interface StoredSong {
  songKey: string;
  displayName: string;
  videoCount: number;
  talentCount: number;
}

const NO_STOPLIST: ReadonlySet<string> = new Set();

/** The current key of a stored one. */
const currentKey = (songKey: string, canonicalTag: CanonicalTag) =>
  songOf(songKey, NO_STOPLIST, canonicalTag)?.key;

/** Whether any row was stored under an alternate spelling. */
export function hasOldSongKeys(songs: readonly StoredSong[], canonicalTag: CanonicalTag): boolean {
  return songs.some(({ songKey }) => currentKey(songKey, canonicalTag) !== songKey);
}

/**
 * Replaces each song that has an old key with the song page's numbers. Adding
 * the stored rows up would count shared videos and people twice. A song that
 * has no page is left out. The order is the same as `getSongCatalog`'s.
 */
export function mergeStoredSongs(
  songs: readonly StoredSong[],
  videos: readonly MusicVideo[],
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): StoredSong[] {
  const changed = new Set<string | undefined>();
  for (const { songKey } of songs) {
    const key = currentKey(songKey, canonicalTag);
    if (key !== songKey) changed.add(key);
  }
  if (changed.size === 0) return [...songs];

  const keys = [...changed].filter((key) => key !== undefined);
  const songVideos = videosOfSongs(videos, stoplist, keys, canonicalTag);
  const merged = keys.flatMap((songKey) => {
    const hub = collectSongHub(songVideos, stoplist, songKey, canonicalTag);
    if (!hub) return [];
    return [
      {
        songKey,
        displayName: hub.displayName,
        videoCount: hub.originals.length + hub.covers.length,
        talentCount: hub.talentCount,
      },
    ];
  });
  return [
    ...songs.filter(({ songKey }) => !changed.has(currentKey(songKey, canonicalTag))),
    ...merged,
  ].sort(
    (a, b) =>
      b.videoCount - a.videoCount ||
      b.talentCount - a.talentCount ||
      (a.songKey < b.songKey ? -1 : 1),
  );
}

/**
 * Shows each rising song once, under its current key. `entries` is in order of
 * views gained, so the largest gain is kept. Gains can't be added: a video with
 * two spellings is in both. The kept gain may therefore be too low, never too
 * high, until the job next runs.
 */
export function mergeRisingSongs<T extends Pick<StoredSong, 'songKey' | 'displayName'>>(
  entries: readonly T[],
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): T[] {
  const merged = new Map<string, T>();
  for (const entry of entries) {
    const song = songOf(entry.songKey, stoplist, canonicalTag);
    if (!song || merged.has(song.key)) continue;
    merged.set(
      song.key,
      song.key === entry.songKey ? entry : { ...entry, songKey: song.key, displayName: song.name },
    );
  }
  return [...merged.values()];
}
