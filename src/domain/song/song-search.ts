/**
 * Finds the songs a search is about. The video search hides Shorts and karaoke
 * by default, so a song with 52 videos can show as 2. Matching songs first makes
 * the whole song reachable.
 *
 * Matches on the canonical song key, built in memory from the cached catalog:
 * no extra database read, and no cache entry per search.
 */

import { type MusicVideo, normalizeForSearch, songTagsOf } from '../video/music';
import { songKeyFromTag } from './song-key';

/** Same folding as the video search, so both find the same spellings. */
const fold = (text: string) => normalizeForSearch(songKeyFromTag(text));

/**
 * Matching song keys: exact, then prefix, then partial. Within each, songs with
 * more videos come first. `canonicalKey` maps known alternative spellings to
 * their song, as the song page does; it is passed in because it lives in the
 * ingestion layer. A match is returned as the song its page would show.
 */
export function searchSongKeys(
  q: string | undefined,
  videoCounts: ReadonlyMap<string, number>,
  { limit, canonicalKey = (key) => key }: { limit: number; canonicalKey?: (key: string) => string },
): string[] {
  const typed = songKeyFromTag(q ?? '');
  if (typed === '') return [];
  const queries = [...new Set([fold(typed), fold(canonicalKey(typed))])].map((text) => ({
    text,
    // One character matches far too much unless it is the whole name.
    exactOnly: [...text].length < 2,
  }));

  const ranks = new Map<string, number>();
  for (const key of videoCounts.keys()) {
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
): MusicVideo[] {
  if (songKeys.length === 0) return [];
  const wanted = new Set(songKeys);
  return videos.filter((video) =>
    songTagsOf(video, stoplist).some((tag) => wanted.has(songKeyFromTag(tag))),
  );
}
