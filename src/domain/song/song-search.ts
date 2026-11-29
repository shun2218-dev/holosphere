/**
 * Finds the songs a search is about. The video search hides Shorts and karaoke
 * by default, so a song with 52 videos can show as 2. Matching songs first makes
 * the whole song reachable.
 *
 * Matches on the canonical song key, built in memory from the cached catalog:
 * no extra database read, and no cache entry per search.
 */

import { type MusicVideo, songTagsOf } from '../video/music';
import { songKeyFromTag } from './song-key';

/** Better matches first. `null` means no match. */
function matchRank(key: string, query: string): 0 | 1 | 2 | null {
  if (key === query) return 0;
  // One character matches far too much unless it is the whole name.
  if ([...query].length < 2) return null;
  if (key.startsWith(query)) return 1;
  return key.includes(query) ? 2 : null;
}

/**
 * Matching song keys: exact, then prefix, then partial. Within each, songs with
 * more videos come first. `canonicalKey` maps known alternative spellings to
 * their song; it is passed in because it lives in the ingestion layer.
 */
export function searchSongKeys(
  q: string | undefined,
  videoCounts: ReadonlyMap<string, number>,
  { limit, canonicalKey }: { limit: number; canonicalKey?: (key: string) => string },
): string[] {
  const typed = songKeyFromTag(q ?? '');
  if (typed === '') return [];
  const query = canonicalKey ? songKeyFromTag(canonicalKey(typed)) : typed;

  return [...videoCounts]
    .flatMap(([key, count]) => {
      const ranks = [matchRank(key, query), matchRank(key, typed)].filter((r) => r !== null);
      return ranks.length === 0 ? [] : [{ key, count, rank: Math.min(...ranks) }];
    })
    .sort((a, b) => a.rank - b.rank || b.count - a.count || (a.key < b.key ? -1 : 1))
    .slice(0, limit)
    .map((match) => match.key);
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
