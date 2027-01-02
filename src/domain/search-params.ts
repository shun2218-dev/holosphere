import type { MusicFormat } from './video/music';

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

/**
 * A `URLSearchParams` in the shape a page's `searchParams` has: a repeated param
 * becomes a list. A route handler reads its query through this, so {@link first}
 * picks the same value the page does (`Object.fromEntries` would keep the last).
 */
export function rawSearchParamsOf(params: URLSearchParams): RawSearchParams {
  // `fromEntries` makes every name an own key, which `raw[key] = …` doesn't for all names.
  return Object.fromEntries(
    [...new Set(params.keys())].map((key) => {
      const values = params.getAll(key);
      return [key, values.length === 1 ? values[0] : values];
    }),
  );
}

/** A repeated param (`?type=a&type=b`) keeps its first value, matching `URLSearchParams.get`. */
export const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** `?shorts=`: Shorts alone, or together with what else shows. */
export type ShortsParam = 'only' | 'include';

/** `?shorts=only|include`; anything else (including absence) means no Shorts. */
export const parseShortsParam = (value: string | undefined): ShortsParam | undefined =>
  value === 'only' || value === 'include' ? value : undefined;

/** `?karaoke=1`; anything else (including absence) means no karaoke. */
export const parseKaraokeParam = (value: string | undefined): true | undefined =>
  value === '1' ? true : undefined;

/**
 * The formats `?shorts=` and `?karaoke=` ask for. Regular videos show unless the link
 * asks for Shorts only, or `regular` is off (`?video=0`, the catalog only).
 */
export function formatsOfParams(
  shorts: ShortsParam | undefined,
  karaoke: boolean | undefined,
  regular = true,
): MusicFormat[] {
  if (shorts === 'only') return ['shorts'];
  return [
    ...(regular ? (['video'] as const) : []),
    ...(shorts ? (['shorts'] as const) : []),
    ...(karaoke ? (['karaoke'] as const) : []),
  ];
}
