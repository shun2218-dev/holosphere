/**
 * Finds the songs a search is about. The video search hides Shorts and karaoke
 * by default, so a song with 52 videos can show as 2. Matching songs first makes
 * the whole song reachable.
 *
 * Matches on the canonical song key, built in memory from the cached catalog:
 * no extra database read, and no cache entry per search.
 */

import { type MusicVideo, normalizeForSearch } from '../video/music';
import { songKeyFromTag } from './song-key';
import { type CanonicalTag, songsOf } from './song-tags';

/** Same folding as the video search, so both find the same spellings. */
const fold = (text: string) => normalizeForSearch(songKeyFromTag(text));

/**
 * Matching song keys: exact, then prefix, then partial. Within each, songs with
 * more videos come first. `canonicalKey` maps known alternative spellings to
 * their song, as the song page does; it is passed in because it lives in the
 * ingestion layer. `videoCounts` has each song once, so `spellings` adds the
 * other keys the videos use, which a search may match in part. A match is
 * returned as the song its page would show.
 */
export function searchSongKeys(
  q: string | undefined,
  videoCounts: ReadonlyMap<string, number>,
  {
    limit,
    canonicalKey = (key) => key,
    spellings = [],
  }: { limit: number; canonicalKey?: CanonicalTag; spellings?: Iterable<string> },
): string[] {
  const typed = songKeyFromTag(q ?? '');
  if (typed === '') return [];
  const queries = [...new Set([fold(typed), fold(canonicalKey(typed))])].map((text) => ({
    text,
    // One character matches far too much unless it is the whole name.
    exactOnly: [...text].length < 2,
  }));

  const ranks = new Map<string, number>();
  for (const key of new Set([...videoCounts.keys(), ...spellings])) {
    const name = fold(key);
    let rank = Number.POSITIVE_INFINITY;
    for (const { text, exactOnly } of queries) {
      if (name === text) rank = 0;
      else if (exactOnly) continue;
      else if (name.startsWith(text)) rank = Math.min(rank, 1);
      else if (name.includes(text)) rank = Math.min(rank, 2);
    }
    if (rank === Number.POSITIVE_INFINITY) continue;
    const song = songKeyFromTag(canonicalKey(key));
    if (videoCounts.has(song)) ranks.set(song, Math.min(rank, ranks.get(song) ?? rank));
  }

  const count = (key: string) => videoCounts.get(key) ?? 0;
  return [...ranks]
    .sort(([a, rankA], [b, rankB]) => rankA - rankB || count(b) - count(a) || (a < b ? -1 : 1))
    .slice(0, limit)
    .map(([key]) => key);
}

/** Every video of the given songs, in the original order. */
export function videosOfSongs(
  videos: readonly MusicVideo[],
  stoplist: ReadonlySet<string>,
  songKeys: readonly string[],
  canonicalTag: CanonicalTag,
): MusicVideo[] {
  if (songKeys.length === 0) return [];
  const wanted = new Set(songKeys);
  return videos.filter((video) =>
    [...songsOf(video, stoplist, canonicalTag).keys()].some((key) => wanted.has(key)),
  );
}
