/**
 * Corrects songs the nightly job stored under an alternate spelling, so that
 * pages link to the right songs before the job next runs (#308). Songs whose
 * keys are all current come back unchanged: they are a nightly snapshot, so new
 * videos wait for the next run, whichever spelling they use.
 */

import { collectSongHub } from './song-hub';
import { type CanonicalTag, type SongGroup, songOf } from './song-tags';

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
 * has no page is left out. Songs are sorted by the same fields as in
 * `getSongCatalog`, but the database can order equal songs' keys differently.
 */
export function mergeStoredSongs(
  songs: readonly StoredSong[],
  groups: ReadonlyMap<string, SongGroup>,
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): StoredSong[] {
  const changed = new Set<string | undefined>();
  for (const { songKey } of songs) {
    const key = currentKey(songKey, canonicalTag);
    if (key !== songKey) changed.add(key);
  }
  if (changed.size === 0) return [...songs];

  const merged = [...changed].flatMap((songKey) => {
    const group = songKey && groups.get(songKey);
    const hub = group && collectSongHub(group.videos, stoplist, songKey, canonicalTag);
    if (!hub) return [];
    return [
      {
        songKey,
        displayName: hub.displayName,
        videoCount: group.videos.length,
        talentCount: group.talents.size,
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
 * The rising songs under their current keys. A gain stored under an alternate
 * spelling covers only the videos tagged with it, so it is the song's gain only
 * when no video uses another spelling. Otherwise the song is left out until the
 * job next runs: adding the gains up, or showing one of them, could be too high
 * or too low. A song stored only under its official name can't be checked, so
 * its gain may be wrong until then, and songs outside the stored top rows may
 * be missing.
 */
export function mergeRisingSongs<T extends Pick<StoredSong, 'songKey' | 'displayName'>>(
  entries: readonly T[],
  groups: ReadonlyMap<string, SongGroup>,
  canonicalTag: CanonicalTag,
): T[] {
  const songs = entries.map((entry) => ({
    entry,
    song: songOf(entry.songKey, NO_STOPLIST, canonicalTag),
  }));
  const changed = new Set(
    songs.filter(({ entry, song }) => song?.key !== entry.songKey).map(({ song }) => song?.key),
  );
  return songs.flatMap(({ entry, song }) => {
    if (!song) return [];
    if (!changed.has(song.key)) return [entry];
    const spellings = groups.get(song.key)?.spellings;
    return spellings?.size === 1 && spellings.has(entry.songKey)
      ? [{ ...entry, songKey: song.key, displayName: song.name }]
      : [];
  });
}
