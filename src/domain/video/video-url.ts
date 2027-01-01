/**
 * URL codec for the `/music` video catalog (epic #153, issue #155) — the single
 * place where the catalog's URL state is parsed and generated. The song hub has
 * its own codec (`../song/song-url.ts`); the `?shorts=` / `?karaoke=` grammar
 * both share lives in `../search-params.ts`. The URL is the *only*
 * source of truth for the catalog view (`?q= ?type= ?mode= ?video= ?shorts=
 * ?karaoke= ?branch= ?page=`), so every component builds its links through these helpers
 * instead of hand-assembling query strings.
 *
 * Two invariants live here, pinned by unit tests:
 *
 *   1. **Defaults are absent.** The default view (regular videos only, page 1)
 *      serializes to a *bare* `/{lang}/music`, so canonical URLs stay shareable and
 *      cache-friendly.
 *   2. **Changing a facet resets the page.** `musicCatalogHref` only appends
 *      `page` when explicitly asked (pagination links); facet/search links call
 *      it without a page argument, so a filter change can never strand the user
 *      on `?page=7` of a two-page result.
 *
 * Like every `src/domain` module this is pure and framework-free — it takes the
 * already-awaited `searchParams` record, never a Next.js request object.
 */

import { BRANCH_PARAM, parseBranchParam } from '../branch/branch-param';
import {
  first,
  formatsOfParams,
  parseKaraokeParam,
  parseShortsParam,
  type RawSearchParams,
} from '../search-params';
import { BRANCHES } from '../types';
import {
  DEFAULT_FORMATS,
  MUSIC_CATEGORIES,
  MUSIC_FORMATS,
  MUSIC_MODES,
  type MusicFilter,
} from './music';

/** Parsed URL state: the facet/search filter plus the requested 1-based page. */
export interface MusicCatalogQuery {
  filter: MusicFilter;
  /** ≥ 1; malformed/absent input parses to 1 (final clamping is `paginate`'s job). */
  page: number;
}

/**
 * A comma list (`?branch=jp,en`) as the known values in it, in the order of `known`, so a
 * state has one URL. Nothing known means the group isn't filtered.
 */
function parseList<T>(
  value: string | undefined,
  known: readonly T[],
  parse: (part: string) => T | undefined,
): T[] | undefined {
  const asked = new Set(value?.split(',').map(parse));
  const found = known.filter((item) => asked.has(item));
  return found.length > 0 ? found : undefined;
}

/**
 * Parse the raw `searchParams` record into the catalog's canonical state.
 * Unknown or malformed values fall back to the default view rather than
 * throwing — a shared URL with a typo'd facet still renders the catalog.
 */
export function parseMusicSearchParams(searchParams: RawSearchParams): MusicCatalogQuery {
  const filter: MusicFilter = {};

  const q = first(searchParams.q)?.trim();
  if (q) filter.q = q;

  const types = parseList(first(searchParams.type), MUSIC_CATEGORIES, (part) =>
    MUSIC_CATEGORIES.find((type) => type === part),
  );
  if (types) filter.types = types;

  const modes = parseList(first(searchParams.mode), MUSIC_MODES, (part) =>
    MUSIC_MODES.find((mode) => mode === part),
  );
  if (modes) filter.modes = modes;

  const formats = formatsOfParams(
    parseShortsParam(first(searchParams.shorts)),
    parseKaraokeParam(first(searchParams.karaoke)),
    first(searchParams.video) !== '0',
  );
  // The default stays unset so hrefs stay minimal.
  if (!isDefaultFormats(formats)) filter.formats = formats;

  const branches = parseList(first(searchParams.branch), BRANCHES, parseBranchParam);
  if (branches) filter.branches = branches;

  const rawPage = Number(first(searchParams.page));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  return { filter, page };
}

const isDefaultFormats = (formats: MusicFilter['formats'] = DEFAULT_FORMATS): boolean =>
  formats.length === DEFAULT_FORMATS.length &&
  DEFAULT_FORMATS.every((format) => formats.includes(format));

/**
 * The formats as params. Links from before #708 keep their meaning: `shorts=include` and
 * `karaoke=1` add to the regular videos, and `shorts=only` is Shorts alone. `video=0`
 * takes the regular videos out, and by itself means that nothing is chosen.
 */
function formatParams(formats: NonNullable<MusicFilter['formats']>): [string, string][] {
  const [regular, shorts, karaoke] = MUSIC_FORMATS.map((format) => formats.includes(format));
  if (shorts && !regular && !karaoke) return [['shorts', 'only']];
  const params: [string, string][] = [];
  if (!regular) params.push(['video', '0']);
  if (shorts) params.push(['shorts', 'include']);
  if (karaoke) params.push(['karaoke', '1']);
  return params;
}

/**
 * The filter's non-default params as ordered `[name, value]` pairs — the shared
 * currency between href generation and the search form's hidden inputs. Default
 * values (regular videos only, empty lists, empty `q`) are omitted entirely.
 */
export function musicFilterParams(filter: MusicFilter): [string, string][] {
  const params: [string, string][] = [];
  const q = filter.q?.trim();
  if (q) params.push(['q', q]);
  // In the order `parseList` reads them, so a state has one URL.
  const types = MUSIC_CATEGORIES.filter((type) => filter.types?.includes(type));
  if (types.length > 0) params.push(['type', types.join(',')]);
  const modes = MUSIC_MODES.filter((mode) => filter.modes?.includes(mode));
  if (modes.length > 0) params.push(['mode', modes.join(',')]);
  params.push(...formatParams(filter.formats ?? DEFAULT_FORMATS));
  const branches = BRANCHES.filter((branch) => filter.branches?.includes(branch));
  if (branches.length > 0) {
    params.push(['branch', branches.map((branch) => BRANCH_PARAM[branch]).join(',')]);
  }
  return params;
}

/**
 * Hidden `<input>` pairs for the GET search form: everything *except* `q` (the
 * visible search input owns it) and `page` (a new search always restarts at
 * page 1 — the page-reset rule, applied to form submission).
 */
export function musicHiddenFormParams(filter: MusicFilter): [string, string][] {
  return musicFilterParams(filter).filter(([name]) => name !== 'q');
}

/**
 * Catalog-grammar href rooted at an arbitrary base path. Facet/search links pass only the
 * new filter — no `page` — so changing any dimension resets to page 1;
 * pagination links pass their explicit target page (page 1 serializes bare).
 */
export function musicHrefAt(basePath: string, filter: MusicFilter = {}, page = 1): string {
  const params = musicFilterParams(filter);
  if (Number.isInteger(page) && page > 1) params.push(['page', String(page)]);
  // A comma is allowed in a query, and `branch=jp,en` is easier to read.
  const query = new URLSearchParams(params).toString().replaceAll('%2C', ',');
  return `${basePath}${query ? `?${query}` : ''}`;
}

/** Canonical catalog href — see {@link musicHrefAt} for the grammar rules. */
export function musicCatalogHref(lang: string, filter: MusicFilter = {}, page = 1): string {
  return musicHrefAt(`/${lang}/music`, filter, page);
}

/** One pagination slot: a page number or a gap between non-adjacent numbers. */
export type PaginationItem = number | 'ellipsis';

/**
 * The compact page-number window the pager renders: first, last, and three pages
 * around the current one (at either end, the three nearest that end, #639), with `'ellipsis'` marking each elided run. Out-of-range
 * `page` values are clamped so a stale URL still renders a sane pager.
 */
export function paginationItems(page: number, totalPages: number): PaginationItem[] {
  if (totalPages <= 1) return totalPages === 1 ? [1] : [];
  const current = Math.min(Math.max(page, 1), totalPages);

  // The middle of the three: never page 1 or the last page, so an end has three too.
  const middle = Math.min(Math.max(current, 2), totalPages - 1);
  const wanted = new Set<number>([1, totalPages, middle - 1, middle, middle + 1]);
  const pages = Array.from(wanted)
    .filter((n) => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b);

  const items: PaginationItem[] = [];
  let previous = 0;
  for (const n of pages) {
    if (previous && n - previous === 2)
      items.push(previous + 1); // no ellipsis for a 1-page gap
    else if (previous && n - previous > 2) items.push('ellipsis');
    items.push(n);
    previous = n;
  }
  return items;
}
