/**
 * URL codec for the song hub (`/music/songs/[songKey]`, issue #156) — the single
 * place where one song's view state is parsed and generated.
 *
 * Split out of `music-url.ts`, which had grown to carry three objects' URLs at
 * once (the video catalog, the song hub, and a talent's music page). The hub
 * shares the catalog's `?shorts=` / `?karaoke=` grammar deliberately (issue
 * #156: "same parameters as the catalog"), so both codecs import those parsers
 * from `../search-params` — neither object's codec depends on the other's.
 *
 * Pure and framework-free like every `src/domain` module: it takes the
 * already-awaited `searchParams` record, never a Next.js request object.
 */

import {
  first,
  parseKaraokeParam,
  parseShortsParam,
  type RawSearchParams,
  type ShortsParam,
} from '../search-params';
import type { MusicDisplayKind } from '../video/music';
import { songKeySegment } from './song-key';
import type { LineageSort } from './song-lineage';

/**
 * The song hub's URL state (issue #156). Like {@link MusicFilter}, every
 * default is expressed by absence so the canonical hub URL stays bare:
 * every video, in posting order, with only the first ones shown.
 */
export interface SongHubView {
  /** `'chrono'` is the default; `'views'` is the `?sort=views` opt-in. */
  sort: LineageSort;
  /** `?kind=`: only originals, covers or dance covers. */
  kind?: MusicDisplayKind;
  /** `?all=1`: the whole list instead of only the first videos. */
  all?: boolean;
  /**
   * `?shorts=` and `?karaoke=1` from older links, with the catalog's meaning.
   * When either is present, whichever isn't asked for is hidden; a karaoke Short
   * counts as a Short (#708). When both are absent, every video shows. The page itself no longer adds them.
   */
  shorts?: ShortsParam;
  karaoke?: boolean;
}

const KINDS: ReadonlySet<string> = new Set<MusicDisplayKind>(['original', 'cover', 'dance']);

/**
 * Parse the hub's `searchParams` (`?sort= ?kind= ?all= ?shorts= ?karaoke=`). Unknown or
 * malformed values fall back to the default view rather than throwing — a
 * typo'd sort still renders the chronological lineage.
 */
export function parseSongHubSearchParams(searchParams: RawSearchParams): SongHubView {
  const view: SongHubView = { sort: first(searchParams.sort) === 'views' ? 'views' : 'chrono' };

  const kind = first(searchParams.kind);
  if (kind && KINDS.has(kind)) view.kind = kind as MusicDisplayKind;
  if (first(searchParams.all) === '1') view.all = true;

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
  if (view?.kind) params.push(['kind', view.kind]);
  if (view?.all) params.push(['all', '1']);
  if (view?.shorts === 'only' || view?.shorts === 'include') {
    params.push(['shorts', view.shorts]);
  }
  if (view?.karaoke) params.push(['karaoke', '1']);
  const query = new URLSearchParams(params).toString();
  return `/${lang}/music/songs/${songKeySegment(songKey)}${query ? `?${query}` : ''}`;
}
