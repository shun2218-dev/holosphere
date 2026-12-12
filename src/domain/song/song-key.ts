/**
 * Song-key codec (epic #153, issue #154) — the canonical mapping between a
 * song-name tag ("フォニイ", "Stellar Stellar") and the `[songKey]` URL segment
 * of the song-hub route `/[lang]/music/songs/[songKey]`.
 *
 * The key is a *canonical form*, not the original spelling: NFKC + lower-case
 * with whitespace/hyphen runs folded to a single `-`. To match a tag to a song,
 * use `songOf`/`songsOf` (`song-tags.ts`), which also resolve known spellings:
 * comparing keys alone misses them. The display name is the official name, or a
 * tag spelling from the videos, so the key can be lossy about case/width without
 * ever showing a mangled title.
 *
 * ⚠️ COMPATIBILITY: these keys become public URLs (the song hub is an SEO
 * landing page). Any change to the normalization below breaks every previously
 * shared/indexed link, so a future change MUST keep accepting old keys (e.g.
 * via a redirect map). The unit tests pin the current scheme on purpose —
 * treat a failing codec test as a breaking-change alarm, not a snapshot to
 * update casually (risk R10).
 *
 * The key is written into the URL by {@link songKeySegment} (#352), which escapes
 * a `%` as `~25` the way the tag view does (`../url-segment.ts`). Every key that
 * already had a working URL keeps it.
 */

import { valueFromSegment, valueSegment } from '../url-segment';

/**
 * Canonicalize a song tag into its key form. Returns `''` for inputs that are
 * only whitespace/hyphens — callers treat that as "no key" (no hub link).
 */
export function songKeyFromTag(tag: string): string {
  return tag
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s　-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * A song key as one URL segment (#352). A `%` is written as `~25`: an encoded
 * `%25` makes Next answer 500 before the page runs. A `~` is escaped only where it
 * would read as an escape, and a key of only dots as `~2E`, so every key whose URL
 * worked before keeps the same URL.
 */
export function songKeySegment(key: string): string {
  return valueSegment(key, 'when-ambiguous');
}

/**
 * Recover the canonical key from a raw URL segment, which may arrive
 * percent-encoded (Next passes dynamic params through undecoded). Returns
 * `null` for malformed encodings (`%E0%A4%A` …) or inputs that normalize to
 * nothing — the page maps `null` to `notFound()`.
 */
export function tagFromSongKey(rawSegment: string): string | null {
  const decoded = valueFromSegment(rawSegment);
  if (decoded === null) return null;
  const key = songKeyFromTag(decoded);
  return key === '' ? null : key;
}
