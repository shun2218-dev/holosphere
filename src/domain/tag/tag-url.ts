/**
 * URL codec for the tag view (`/tags/[tag]`).
 *
 * Tags are free vocabulary — Japanese game titles, event names, `#shorts` —
 * so the segment is percent-encoded on the way out and decoded on the way in,
 * and a malformed encoding resolves to `null` rather than throwing (the page
 * maps `null` to its empty state, not a 404: an unknown tag is a tag nobody
 * has used yet).
 */

/** Locale-prefixed path to one tag's view. */
export function tagPath(lang: string, tag: string): string {
  return `/${lang}/tags/${encodeURIComponent(tag)}`;
}

/**
 * Recover a tag from a raw URL segment, which may arrive percent-encoded (Next
 * passes dynamic params through undecoded). Returns `null` for a malformed
 * encoding or a segment that is empty once trimmed.
 */
export function tagFromParam(rawSegment: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    return null;
  }
  const trimmed = decoded.trim();
  return trimmed === '' ? null : trimmed;
}
