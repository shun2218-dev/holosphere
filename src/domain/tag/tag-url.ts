/**
 * URL codec for the tag view (`/tags/[tag]`).
 *
 * Tags are free vocabulary — Japanese game titles, event names, `#shorts` —
 * so the segment is percent-encoded on the way out and decoded on the way in,
 * and a malformed encoding resolves to `null` rather than throwing (the page
 * maps `null` to its empty state, not a 404: an unknown tag is a tag nobody
 * has used yet).
 *
 * A `%` in the tag itself is written as `~25`, and `~` as `~7E`. Next decodes the
 * segment an extra time while matching the route, so `100%25` makes it answer 500
 * before the page runs. Without a `%` left, decoding again changes nothing. Every
 * other tag keeps its plain encoding, and an old link with a bare `~` still works.
 *
 * A tag that is only `.` or `..` is written as `~2E` or `~2E~2E`. URL parsers drop
 * those segments, even as `%2E`. `~2E` means a dot only when it's the whole segment,
 * and a real `~2E` is written as `~7E2E`.
 */

const DOTS = /^\.{1,2}$/;
const ESCAPED_DOTS = /^(~2E){1,2}$/;

/** A tag as one URL segment. */
export function tagSegment(tag: string): string {
  if (DOTS.test(tag)) return tag.replaceAll('.', '~2E');
  const escaped = tag.replace(/[%~]/g, (char) => (char === '%' ? '~25' : '~7E'));
  return encodeURIComponent(escaped);
}

/** Locale-prefixed path to one tag's view. */
export function tagPath(lang: string, tag: string): string {
  return `/${lang}/tags/${tagSegment(tag)}`;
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
  if (ESCAPED_DOTS.test(decoded)) return decoded.replaceAll('~2E', '.');
  const trimmed = decoded.replace(/~(25|7E)/g, (_, code) => (code === '25' ? '%' : '~')).trim();
  return trimmed === '' ? null : trimmed;
}
