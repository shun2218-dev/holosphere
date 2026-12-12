/**
 * One free-text value as one URL path segment — the rule shared by the tag view
 * (`/tags/[tag]`, #329) and the song hub (`/music/songs/[songKey]`, #352).
 *
 * The segment is percent-encoded on the way out and decoded on the way in. A
 * malformed encoding resolves to `null` rather than throwing.
 *
 * A `%` in the value is written as `~25`, and `~` as `~7E`. Next decodes the
 * segment an extra time while matching the route, so `100%25` makes it answer 500
 * before the page runs. Without a `%` left, decoding again changes nothing. A bare
 * `~` that isn't followed by `25` or `7E` reads as itself.
 *
 * A value that is only `.` or `..` is written as `~2E` or `~2E~2E`. URL parsers
 * drop those segments, even as `%2E`. `~2E` means a dot only when it's the whole
 * segment, and a real `~2E` is written as `~7E2E`.
 */

const DOTS = /^\.{1,2}$/;
const ESCAPED_DOTS = /^(~2E){1,2}$/;

/**
 * Which `~` to escape. `'always'` escapes every one (the tag view's links since
 * #329). `'when-ambiguous'` escapes only a `~` that would otherwise read as an
 * escape, so a value whose URL already worked keeps the same URL (the song hub).
 */
export type TildeEscaping = 'always' | 'when-ambiguous';

/** A value as one URL segment. */
export function valueSegment(value: string, tilde: TildeEscaping): string {
  if (DOTS.test(value)) return value.replaceAll('.', '~2E');
  const pattern = tilde === 'always' || ESCAPED_DOTS.test(value) ? /[%~]/g : /%|~(?=25|7E)/g;
  const escaped = value.replace(pattern, (char) => (char === '%' ? '~25' : '~7E'));
  return encodeURIComponent(escaped);
}

/**
 * Recover a value from a raw URL segment, which may arrive percent-encoded (Next
 * passes dynamic params through undecoded) or already decoded. Returns `null` for
 * a malformed encoding. It reads both escaping modes.
 */
export function valueFromSegment(rawSegment: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    return null;
  }
  if (ESCAPED_DOTS.test(decoded)) return decoded.replaceAll('~2E', '.');
  return decoded.replace(/~(25|7E)/g, (_, code) => (code === '25' ? '%' : '~'));
}
