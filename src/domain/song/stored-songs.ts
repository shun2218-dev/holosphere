/**
 * Corrects songs the nightly job stored under an alternate spelling, so that
 * pages link to the right songs before the job next runs (#308). Rising songs
 * can't be corrected from the catalog, so they are left out instead. Songs whose
 * keys are all current come back unchanged: they are a nightly snapshot, so new
 * videos wait for the next run, whichever spelling they use.
 */

import { heroArtOf, pickSongHero, type SongArt } from './song-hero';
import { collectSongHub } from './song-hub';
import { type CanonicalTag, type SongGroup, songOf } from './song-tags';

export interface StoredSong {
  songKey: string;
  displayName: string;
  videoCount: number;
  talentCount: number;
  /** The picture at the top of the song's page. Null until the nightly job has chosen it (#706). */
  art: SongArt | null;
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
        art: heroArtOf(pickSongHero(group.videos)),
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

/** Gives each song without a stored picture the one its page has today. */
export function withArt(
  songs: readonly StoredSong[],
  groups: ReadonlyMap<string, SongGroup>,
): StoredSong[] {
  return songs.map((song) =>
    song.art
      ? song
      : { ...song, art: heroArtOf(pickSongHero(groups.get(song.songKey)?.videos ?? [])) },
  );
}

/**
 * The stored rising songs, without any song that has a row under an old key. Such
 * a gain covers only the videos that had that spelling when the job ran. Today's
 * tags can't show that those were all of the song's videos, and the song's other
 * rows may not be stored: only the top rows are, and only if they gained views.
 * So the song is left out until the job next runs, even if its gain was right.
 *
 * Rows with current keys are kept as stored. If a song's old-key rows weren't
 * stored, its gain can't be checked and may be too high or too low.
 */
export function currentRisingSongs<T extends Pick<StoredSong, 'songKey'>>(
  entries: readonly T[],
  canonicalTag: CanonicalTag,
): T[] {
  const rows = entries.map((entry) => ({ entry, key: currentKey(entry.songKey, canonicalTag) }));
  const old = new Set(rows.filter(({ entry, key }) => key !== entry.songKey).map(({ key }) => key));
  return rows.filter(({ key }) => !old.has(key)).map(({ entry }) => entry);
}
