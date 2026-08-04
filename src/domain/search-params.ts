import type { ShortsFacet } from './video/music';

/**
 * The URL-parameter grammar the object codecs share.
 *
 * `?shorts=` and `?karaoke=` mean the same thing on the video catalog and on a
 * song hub — issue #156 made that deliberate ("same parameters as the
 * catalog"). Two copies of a parser is how two surfaces drift apart, so the
 * shared grammar lives here rather than in either object's codec: both depend
 * on the grammar, and neither depends on the other.
 *
 * Pure and framework-free like every `src/domain` module: it takes the
 * already-awaited `searchParams` record, never a Next.js request object.
 */

/** The shape Next.js delivers after `await searchParams`. */
export type RawSearchParams = Record<string, string | string[] | undefined>;

/** A repeated param (`?type=a&type=b`) keeps its first value, matching `URLSearchParams.get`. */
export const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** `?shorts=only|include`; anything else (including absence) means the default, excluded. */
export const parseShortsParam = (value: string | undefined): ShortsFacet | undefined =>
  value === 'only' || value === 'include' ? value : undefined;

/** `?karaoke=1`; anything else (including absence) means the default, excluded. */
export const parseKaraokeParam = (value: string | undefined): true | undefined =>
  value === '1' ? true : undefined;
