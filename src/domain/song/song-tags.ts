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
  /** The key of the tag as written. Differs from `key` for an alternate spelling. */
  ownKey: string;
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
  if (key === ownKey) return { key, ownKey, name: tag };
  return stoplist.has(normalizeForSearch(official)) ? null : { key, ownKey, name: official };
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

/** One song's videos, in catalog order, each once. */
export interface SongGroup {
  videos: MusicVideo[];
  /** Everyone who hosted or took part. */
  talents: Set<string>;
  /** The keys of the tags as written. */
  spellings: Set<string>;
}

/**
 * Every song in the catalog: key → group. A page builds this once and uses it
 * for all its counts, matches and lists, instead of scanning the catalog again.
 */
export function groupSongs(
  videos: readonly MusicVideo[],
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): Map<string, SongGroup> {
  const groups = new Map<string, SongGroup>();
  for (const video of videos) {
    for (const tag of songTagsOf(video, stoplist)) {
      const song = songOf(tag, stoplist, canonicalTag);
      if (!song) continue;
      let group = groups.get(song.key);
      if (!group) {
        group = { videos: [], talents: new Set(), spellings: new Set() };
        groups.set(song.key, group);
      }
      group.spellings.add(song.ownKey);
      // A second spelling on the same video.
      if (group.videos.at(-1) === video) continue;
      group.videos.push(video);
      group.talents.add(video.hostId);
      for (const id of video.participantIds) group.talents.add(id);
    }
  }
  return groups;
}

/**
 * Every song key in today's catalog, most covered first (then most talents, then
 * key): the songs whose page exists right now. Each key is one `collectSongHub`
 * finds, since both read a video's songs through `songOf`.
 */
export function songKeysByCoverage(groups: ReadonlyMap<string, SongGroup>): string[] {
  return [...groups]
    .sort(
      ([keyA, a], [keyB, b]) =>
        b.videos.length - a.videos.length ||
        b.talents.size - a.talents.size ||
        (keyA < keyB ? -1 : 1),
    )
    .map(([key]) => key);
}
