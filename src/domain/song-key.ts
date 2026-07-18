/**
 * Song-key codec (epic #153, issue #154) — the canonical mapping between a
 * song-name tag ("フォニイ", "Stellar Stellar") and the `[songKey]` URL segment
 * of the song-hub route `/[lang]/music/songs/[songKey]`.
 *
 * The key is a *canonical form*, not the original spelling: NFKC + lower-case
 * with whitespace/hyphen runs folded to a single `-`. Matching is always
 * canonical-vs-canonical (`songKeyFromTag(tag) === key`), and the display name
 * comes from the actual tag spelling on the videos — so the key can be lossy
 * about case/width without ever showing a mangled title.
 *
 * ⚠️ COMPATIBILITY: these keys become public URLs (the song hub is an SEO
 * landing page). Any change to the normalization below breaks every previously
 * shared/indexed link, so a future change MUST keep accepting old keys (e.g.
 * via a redirect map). The unit tests pin the current scheme on purpose —
 * treat a failing codec test as a breaking-change alarm, not a snapshot to
 * update casually (risk R10).
 */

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
 * Recover the canonical key from a raw URL segment, which may arrive
 * percent-encoded (Next passes dynamic params through undecoded). Returns
 * `null` for malformed encodings (`%E0%A4%A` …) or inputs that normalize to
 * nothing — the page maps `null` to `notFound()`.
 */
export function tagFromSongKey(rawSegment: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    return null;
  }
  const key = songKeyFromTag(decoded);
  return key === '' ? null : key;
}

/** Does this tag belong to the hub identified by `key`? */
export function matchesSongKey(tag: string, key: string): boolean {
  return songKeyFromTag(tag) === key;
}
