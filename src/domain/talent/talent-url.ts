/**
 * URL codec for the Talents section (epic #222, issues #223/#224) — the single
 * place a talent path is assembled or a directory query parsed, mirroring
 * `music-url.ts`. Talent pages moved from `/analytics/[talentId]` to
 * `/talents/[talentId]`; building every link through these helpers keeps a
 * stray hand-assembled `/analytics/${id}` from reappearing.
 *
 * The directory's URL is the only source of truth for its view (`?q=` `?branch=`),
 * and — like the catalog — **defaults are expressed by absence**: the unfiltered
 * directory serializes to a bare `/{lang}/talents`, so the canonical URL stays
 * shareable and cache-friendly.
 *
 * Pure and framework-free, like every `src/domain` module.
 */

import { BRANCH_PARAM, parseBranchParam } from '../branch/branch-param';
import { GENERATIONS, type GenerationId } from '../types';
import type { TalentDirectoryFilter } from './talent-directory';
import {
  ALL_SHORTS,
  canonicalPair,
  type PairQuery,
  pairHostParam,
  type TalentPair,
} from './talent-pair';

/** The shape Next.js delivers after `await searchParams`. */
export type RawTalentSearchParams = Record<string, string | string[] | undefined>;

/** A repeated param (`?branch=a&branch=b`) keeps its first value, like URLSearchParams.get. */
const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Locale-prefixed path to one talent's detail page. */
export function talentPath(lang: string, talentId: string): string {
  return `/${lang}/talents/${encodeURIComponent(talentId)}`;
}

/**
 * Base path of one talent's music sub-view (`/talents/[talentId]/music`).
 *
 * Introduced at `/music/talents/[talentId]` (#157) and moved beneath the talent
 * in the OOUI restructure: one object, one canonical URL, with its other views
 * hanging off it (`docs/OOUI_MODEL.md` §3.1). The old path 308s here.
 */
export function musicTalentPath(lang: string, talentId: string): string {
  return `${talentPath(lang, talentId)}/music`;
}

/**
 * Path to the streams two talents were both in (#400), beneath the first one like the
 * music page. In the order given: a talent's page links with itself first.
 */
export function talentPairPath(lang: string, first: string, second: string): string {
  return `${talentPath(lang, first)}/with/${encodeURIComponent(second)}`;
}

/** The pair's canonical path: the ids in code-unit order, whichever way round they come. */
export function canonicalTalentPairPath(lang: string, one: string, other: string): string {
  const { first, second } = canonicalPair(one, other);
  return talentPairPath(lang, first, second);
}

/**
 * The pair's list at `query`, in the pair's order. Every session newest first on page 1
 * is the bare path, so the URL stays short; a filter or sort link leaves the page out,
 * so changing either starts again at page 1.
 */
export function talentPairHref(
  lang: string,
  pair: TalentPair,
  query: Partial<PairQuery> = {},
): string {
  const params = new URLSearchParams();
  if (query.host) params.set('host', pairHostParam(query.host, pair));
  if (query.sort && query.sort !== 'newest') params.set('sort', query.sort);
  if (query.page !== undefined && Number.isInteger(query.page) && query.page > 1) {
    params.set('page', String(query.page));
  }
  if (query.allShorts) params.set('shorts', ALL_SHORTS);
  const search = params.toString();
  const path = talentPairPath(lang, pair.first, pair.second);
  return search ? `${path}?${search}` : path;
}

/**
 * Locale-less variant for contexts that deliberately let the proxy negotiate
 * the locale (cookie → `Accept-Language`) via its prefix redirect.
 */
export function talentPathBare(talentId: string): string {
  return `/talents/${encodeURIComponent(talentId)}`;
}

const GROUP_IDS: ReadonlySet<string> = new Set(GENERATIONS);

/** Parse a raw `?group=` value (a generation id, any case); `undefined` when unknown. */
export function parseGroupParam(value: string | undefined): GenerationId | undefined {
  const id = value?.toLowerCase();
  return id && GROUP_IDS.has(id) ? (id as GenerationId) : undefined;
}

/** Parse the directory's `?q=` / `?branch=` / `?group=` state. Unknown values are dropped. */
export function parseTalentSearchParams(
  searchParams: RawTalentSearchParams,
): TalentDirectoryFilter {
  const filter: TalentDirectoryFilter = {};

  const q = first(searchParams.q)?.trim();
  if (q) filter.q = q;

  const branch = parseBranchParam(first(searchParams.branch));
  if (branch) filter.branch = branch;

  // A group is shown on its own, without the search or the tabs: they don't apply.
  const group = parseGroupParam(first(searchParams.group));
  if (group) return { group };

  return filter;
}

/**
 * The filter's non-default params as ordered `[name, value]` pairs — the shared
 * currency between href generation and the search form's hidden inputs.
 */
export function talentFilterParams(filter: TalentDirectoryFilter): [string, string][] {
  const params: [string, string][] = [];
  const q = filter.q?.trim();
  if (q) params.push(['q', q]);
  if (filter.branch) params.push(['branch', BRANCH_PARAM[filter.branch]]);
  if (filter.group) params.push(['group', filter.group]);
  return params;
}

/** Locale-prefixed directory href for `filter`; the empty filter yields a bare path. */
export function talentsHref(lang: string, filter: TalentDirectoryFilter = {}): string {
  const params = talentFilterParams(filter);
  const query = new URLSearchParams(params).toString();
  return query ? `/${lang}/talents?${query}` : `/${lang}/talents`;
}

/**
 * Params the directory's search form must carry as hidden inputs so submitting a
 * new query preserves the branch selection (`q` is the form's own field).
 */
export function talentHiddenFormParams(filter: TalentDirectoryFilter): [string, string][] {
  return talentFilterParams(filter).filter(([name]) => name !== 'q');
}
