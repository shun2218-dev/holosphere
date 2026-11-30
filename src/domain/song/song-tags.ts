/**
 * Which songs a video belongs to: the one place where spellings of a song are
 * merged (#308). Everything that groups, counts, stores or links songs uses it.
 */

import { type MusicVideo, normalizeForSearch, songTagsOf } from '../video/music';
import { songKeyFromTag } from './song-key';

/**
 * Maps a song key to the song's official spelling, or returns it unchanged. It
 * is passed in because the list of spellings lives in the ingestion layer.
 */
export type CanonicalTag = (songKey: string) => string;

export interface Song {
  key: string;
  /** The tag as written, or the official name when the tag is an alternate spelling. */
  name: string;
}

/**
 * The song a tag or stored key names. Null when it has no key, or when its
 * official name isn't a song name. It looks up the key, not the tag, because a
 * URL only has the key: both must give the same song.
 */
export function songOf(
  tag: string,
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): Song | null {
  const ownKey = songKeyFromTag(tag);
  const official = canonicalTag(ownKey);
  const key = songKeyFromTag(official);
  if (key === '') return null;
  if (key === ownKey) return { key, name: tag };
  return stoplist.has(normalizeForSearch(official)) ? null : { key, name: official };
}

/** A video's songs, each once, in tag order: key → name. */
export function songsOf(
  video: Pick<MusicVideo, 'tags'>,
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): Map<string, string> {
  const songs = new Map<string, string>();
  for (const tag of songTagsOf(video, stoplist)) {
    const song = songOf(tag, stoplist, canonicalTag);
    if (song && !songs.has(song.key)) songs.set(song.key, song.name);
  }
  return songs;
}
