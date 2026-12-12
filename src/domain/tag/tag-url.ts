/**
 * URL codec for the tag view (`/tags/[tag]`).
 *
 * Tags are free vocabulary — Japanese game titles, event names, `#shorts` —
 * so the segment is percent-encoded on the way out and decoded on the way in,
 * and a malformed encoding resolves to `null` rather than throwing (the page
 * maps `null` to its empty state, not a 404: an unknown tag is a tag nobody
 * has used yet).
 *
 * A `%`, a `~` and a tag of only dots are escaped as `../url-segment.ts` describes
 * (#329). Every `~` is escaped here; an old link with a bare `~` still works.
 */

import { valueFromSegment, valueSegment } from '../url-segment';

/** A tag as one URL segment. */
export function tagSegment(tag: string): string {
  return valueSegment(tag, 'always');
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
  const trimmed = valueFromSegment(rawSegment)?.trim();
  return trimmed ? trimmed : null;
}
