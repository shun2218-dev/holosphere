/**
 * Finds the songs a search is about. The video search hides Shorts and karaoke
 * by default, so a song with 52 videos can show as 2. Matching songs first makes
 * the whole song reachable.
 *
 * Matches on the canonical song key, built in memory from the cached catalog:
 * no extra database read, and no cache entry per search.
 */

import { normalizeForSearch } from '../video/music';
import { songKeyFromTag } from './song-key';
import type { CanonicalTag, SongGroup } from './song-tags';

/** Same folding as the video search, so both find the same spellings. */
const fold = (text: string) => normalizeForSearch(songKeyFromTag(text));

/**
 * Matching song keys: exact, then prefix, then partial. Within each, songs with
 * more videos come first. A song matches by its own key or by any spelling its
 * videos use. `canonicalKey` also maps a known spelling that no video uses. It
 * is passed in because it lives in the ingestion layer.
 */
export function searchSongKeys(
  q: string | undefined,
  groups: ReadonlyMap<string, Pick<SongGroup, 'videos' | 'spellings'>>,
  canonicalKey: CanonicalTag,
): string[] {
  const typed = songKeyFromTag(q ?? '');
  if (typed === '') return [];
  const queries = [...new Set([fold(typed), fold(canonicalKey(typed))])].map((text) => ({
    text,
    // One character matches far too much unless it is the whole name.
    exactOnly: [...text].length < 2,
  }));

  const ranks = new Map<string, number>();
  for (const [key, { spellings }] of groups) {
    let rank = Number.POSITIVE_INFINITY;
    for (const spelling of new Set([key, ...spellings])) {
      const name = fold(spelling);
      for (const { text, exactOnly } of queries) {
        if (name === text) rank = 0;
        else if (exactOnly) continue;
        else if (name.startsWith(text)) rank = Math.min(rank, 1);
        else if (name.includes(text)) rank = Math.min(rank, 2);
      }
    }
    if (rank !== Number.POSITIVE_INFINITY) ranks.set(key, rank);
  }

  const count = (key: string) => groups.get(key)?.videos.length ?? 0;
  return [...ranks]
    .sort(([a, rankA], [b, rankB]) => rankA - rankB || count(b) - count(a) || (a < b ? -1 : 1))
    .map(([key]) => key);
}

/**
 * The videos of the given songs. The video search adds them to its own matches,
 * so a search finds the same videos of a song whichever spelling they use.
 */
export function videoIdsOfSongs(
  groups: ReadonlyMap<string, Pick<SongGroup, 'videos'>>,
  songKeys: readonly string[],
): Set<string> {
  return new Set(songKeys.flatMap((key) => groups.get(key)?.videos.map(({ id }) => id) ?? []));
}
