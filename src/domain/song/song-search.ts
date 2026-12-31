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
import type { CanonicalTag } from './song-tags';

/** Same folding as the video search, so both find the same spellings. */
const fold = (text: string) => normalizeForSearch(songKeyFromTag(text));

/**
 * Matching song keys: exact, then prefix, then partial. Within each, songs with
 * more videos come first. The typed text matches a song's own key or any
 * spelling its videos use, and a match on any of them finds the whole song.
 *
 * `canonicalKey` also maps a known spelling that no video uses. Its result must
 * be the song's whole key: `IDOL` means アイドル, not 王道アイドル. It is passed
 * in because it lives in the ingestion layer.
 */
export function searchSongKeys(
  q: string | undefined,
  groups: ReadonlyMap<string, { videos: readonly unknown[]; spellings: ReadonlySet<string> }>,
  canonicalKey: CanonicalTag,
): string[] {
  const typed = songKeyFromTag(q ?? '');
  if (typed === '') return [];
  const converted = songKeyFromTag(canonicalKey(typed));
  const text = fold(typed);
  // One character matches far too much unless it is the whole name. So does text
  // with a hyphen at either end, because keys drop it: `love-` would find "Lovely".
  const exactOnly = [...text].length < 2 || /^-|-$/.test((q ?? '').normalize('NFKC').trim());

  const ranks = new Map<string, number>();
  for (const [key, { spellings }] of groups) {
    let rank = key === converted ? 0 : Number.POSITIVE_INFINITY;
    for (const spelling of new Set([key, ...spellings])) {
      const name = fold(spelling);
      if (name === text) rank = 0;
      else if (exactOnly) continue;
      else if (name.startsWith(text)) rank = Math.min(rank, 1);
      else if (name.includes(text)) rank = Math.min(rank, 2);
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
  groups: ReadonlyMap<string, { videos: readonly Pick<MusicVideo, 'id'>[] }>,
  songKeys: readonly string[],
): Set<string> {
  return new Set(songKeys.flatMap((key) => groups.get(key)?.videos.map(({ id }) => id) ?? []));
}
