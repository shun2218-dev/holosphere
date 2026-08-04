/**
 * URL codec for the song hub (`/music/songs/[songKey]`, issue #156) — the single
 * place where one song's view state is parsed and generated.
 *
 * Split out of `music-url.ts`, which had grown to carry three objects' URLs at
 * once (the video catalog, the song hub, and a talent's music page). The hub
 * shares the catalog's `?shorts=` / `?karaoke=` grammar deliberately (issue
 * #156: "same parameters as the catalog"), so those two parsers are imported
 * from the video codec rather than re-implemented — one grammar, one place.
 *
 * Pure and framework-free like every `src/domain` module: it takes the
 * already-awaited `searchParams` record, never a Next.js request object.
 */

import type { ShortsFacet } from '../video/music';
import {
  first,
  parseKaraokeParam,
  parseShortsParam,
  type RawMusicSearchParams,
} from '../video/video-url';
import type { LineageSort } from './song-lineage';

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
