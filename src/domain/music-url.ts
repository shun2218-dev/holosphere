/**
 * URL codec for the `/music` catalog (epic #153, issue #155) — the single place
 * where the catalog's URL state is parsed and generated. The URL is the *only*
 * source of truth for the catalog view (`?q= ?type= ?mode= ?shorts= ?karaoke=
 * ?branch= ?page=`), so every component builds its links through these helpers
 * instead of hand-assembling query strings.
 *
 * Two invariants live here, pinned by unit tests:
 *
 *   1. **Defaults are absent.** The default view (`shorts` excluded, karaoke
 *      excluded, page 1) serializes to a *bare* `/{lang}/music` — no
 *      `?shorts=exclude&page=1` noise, so canonical URLs stay shareable and
 *      cache-friendly.
 *   2. **Changing a facet resets the page.** `musicCatalogHref` only appends
 *      `page` when explicitly asked (pagination links); facet/search links call
 *      it without a page argument, so a filter change can never strand the user
 *      on `?page=7` of a two-page result.
 *
 * Like every `src/domain` module this is pure and framework-free — it takes the
 * already-awaited `searchParams` record, never a Next.js request object.
 */

import type { MusicFilter, ShortsFacet } from './music';
import type { LineageSort } from './song-lineage';
import { BRANCHES, type BranchId } from './types';

/** The shape Next.js delivers after `await searchParams`. */
export type RawMusicSearchParams = Record<string, string | string[] | undefined>;

/** Parsed URL state: the facet/search filter plus the requested 1-based page. */
export interface MusicCatalogQuery {
  filter: MusicFilter;
  /** ≥ 1; malformed/absent input parses to 1 (final clamping is `paginate`'s job). */
  page: number;
}

/** `?branch=` URL values (lowercase) ↔ canonical {@link BranchId}. */
const BRANCH_PARAM: Record<BranchId, string> = {
  JP: 'jp',
  DEV_IS: 'dev_is',
  EN: 'en',
  ID: 'id',
};

const BRANCH_BY_PARAM = new Map<string, BranchId>(
  BRANCHES.map((branch) => [BRANCH_PARAM[branch], branch]),
);

/** A repeated param (`?type=a&type=b`) keeps its first value, matching URLSearchParams.get. */
const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/**
 * `?shorts=` / `?karaoke=` share one grammar between the catalog and the song
 * hub (issue #156: "same parameters as the catalog"), so both parsers go
 * through these two helpers — the default (excluded) is expressed by absence.
 */
const parseShortsParam = (value: string | undefined): ShortsFacet | undefined =>
  value === 'only' || value === 'include' ? value : undefined;

const parseKaraokeParam = (value: string | undefined): true | undefined =>
  value === '1' ? true : undefined;

/**
 * Parse the raw `searchParams` record into the catalog's canonical state.
 * Unknown or malformed values fall back to the default view rather than
 * throwing — a shared URL with a typo'd facet still renders the catalog.
 */
export function parseMusicSearchParams(searchParams: RawMusicSearchParams): MusicCatalogQuery {
  const filter: MusicFilter = {};

  const q = first(searchParams.q)?.trim();
  if (q) filter.q = q;

  const type = first(searchParams.type);
  if (type === 'cover' || type === 'original') filter.type = type;

  const mode = first(searchParams.mode);
  if (mode === 'solo' || mode === 'collab') filter.mode = mode;

  // Absent/unknown → the default 'exclude' (left unset so hrefs stay minimal).
  const shorts = parseShortsParam(first(searchParams.shorts));
  if (shorts) filter.shorts = shorts;

  if (parseKaraokeParam(first(searchParams.karaoke))) filter.karaoke = true;

  const branch = first(searchParams.branch)?.toLowerCase();
  const branchId = branch ? BRANCH_BY_PARAM.get(branch) : undefined;
  if (branchId) filter.branch = branchId;

  const rawPage = Number(first(searchParams.page));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  return { filter, page };
}

/**
 * The filter's non-default params as ordered `[name, value]` pairs — the shared
 * currency between href generation and the search form's hidden inputs. Default
 * values (`shorts` exclude, `karaoke` off, empty `q`) are omitted entirely.
 */
export function musicFilterParams(filter: MusicFilter): [string, string][] {
  const params: [string, string][] = [];
  const q = filter.q?.trim();
  if (q) params.push(['q', q]);
  if (filter.type) params.push(['type', filter.type]);
  if (filter.mode) params.push(['mode', filter.mode]);
  if (filter.shorts === 'only' || filter.shorts === 'include') {
    params.push(['shorts', filter.shorts]);
  }
  if (filter.karaoke) params.push(['karaoke', '1']);
  if (filter.branch) params.push(['branch', BRANCH_PARAM[filter.branch]]);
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
 * Catalog-grammar href rooted at an arbitrary base path — the shared engine
 * behind the catalog and the talent-music page (issue #157), which reuse the
 * exact same URL grammar on different roots. Facet/search links pass only the
 * new filter — no `page` — so changing any dimension resets to page 1;
 * pagination links pass their explicit target page (page 1 serializes bare).
 */
export function musicHrefAt(basePath: string, filter: MusicFilter = {}, page = 1): string {
  const params = musicFilterParams(filter);
  if (Number.isInteger(page) && page > 1) params.push(['page', String(page)]);
  const query = new URLSearchParams(params).toString();
  return `${basePath}${query ? `?${query}` : ''}`;
}

/** Canonical catalog href — see {@link musicHrefAt} for the grammar rules. */
export function musicCatalogHref(lang: string, filter: MusicFilter = {}, page = 1): string {
  return musicHrefAt(`/${lang}/music`, filter, page);
}

/** Base path of one talent's music page (`/music/talents/[talentId]`, #157). */
export function musicTalentPath(lang: string, talentId: string): string {
  return `/${lang}/music/talents/${encodeURIComponent(talentId)}`;
}

/**
 * The song hub's URL state (issue #156). Like {@link MusicFilter}, every
 * default is expressed by absence so the canonical hub URL stays bare:
 * chronological sort, Shorts excluded, karaoke lives excluded.
 */
export interface SongHubView {
  /** `'chrono'` is the default; `'views'` is the `?sort=views` opt-in. */
  sort: LineageSort;
  /** Same grammar as the catalog's `?shorts=` (absent = excluded). */
  shorts?: ShortsFacet;
  /** Same grammar as the catalog's `?karaoke=1` (absent = excluded). */
  karaoke?: boolean;
}

/**
 * Parse the hub's `searchParams` (`?sort= ?shorts= ?karaoke=`). Unknown or
 * malformed values fall back to the default view rather than throwing — a
 * typo'd sort still renders the chronological lineage.
 */
export function parseSongHubSearchParams(searchParams: RawMusicSearchParams): SongHubView {
  const view: SongHubView = { sort: first(searchParams.sort) === 'views' ? 'views' : 'chrono' };

  const shorts = parseShortsParam(first(searchParams.shorts));
  if (shorts) view.shorts = shorts;

  if (parseKaraokeParam(first(searchParams.karaoke))) view.karaoke = true;

  return view;
}

/**
 * Href of a song hub (`/music/songs/[songKey]`, issue #156). The key must be a
 * non-empty canonical `songKeyFromTag` value — callers gate on that before
 * rendering the link (an empty key means "no hub", never a link to `/songs/`).
 *
 * With no `view` (or the default view) this serializes to the bare canonical
 * path — the same invariant as {@link musicCatalogHref}: defaults are absent.
 */
export function songHubHref(lang: string, songKey: string, view?: Partial<SongHubView>): string {
  const params: [string, string][] = [];
  if (view?.sort === 'views') params.push(['sort', 'views']);
  if (view?.shorts === 'only' || view?.shorts === 'include') {
    params.push(['shorts', view.shorts]);
  }
  if (view?.karaoke) params.push(['karaoke', '1']);
  const query = new URLSearchParams(params).toString();
  return `/${lang}/music/songs/${encodeURIComponent(songKey)}${query ? `?${query}` : ''}`;
}

/** One pagination slot: a page number or a gap between non-adjacent numbers. */
export type PaginationItem = number | 'ellipsis';

/**
 * The compact page-number window the pager renders: first, last, and ±1 around
 * the current page, with `'ellipsis'` marking each elided run. Out-of-range
 * `page` values are clamped so a stale URL still renders a sane pager.
 */
export function paginationItems(page: number, totalPages: number): PaginationItem[] {
  if (totalPages <= 1) return totalPages === 1 ? [1] : [];
  const current = Math.min(Math.max(page, 1), totalPages);

  const wanted = new Set<number>([1, totalPages, current - 1, current, current + 1]);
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
