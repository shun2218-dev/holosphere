/**
 * A talent's music page (#428): one set of counts, from one split of their videos.
 *
 * Every music video they hosted or took part in lands in exactly one tab, so the
 * tabs add up to all of them:
 *
 *   - **Shorts**: every Short, karaoke Shorts included.
 *   - **歌枠**: karaoke streams that aren't Shorts.
 *   - **踊ってみた**: dance covers without singing (#425: they don't count as 歌).
 *   - **歌**: the rest. This is exactly `listSongs`, the population the talent
 *     page picks its songs from, so the talent page, this page's header, the 歌
 *     tab and its list can't disagree.
 *
 * Pure and framework-free, like every `src/domain` module.
 */

import { first, type RawSearchParams } from '../search-params';
import { gainOf, type SongGains } from '../song/song-growth';
import type { SongGroup } from '../song/song-tags';
import type { StreamKind, Talent } from '../types';
import {
  buildFacetCounts,
  filterMusicItems,
  isDance,
  isKaraoke,
  isShorts,
  type MusicDisplayKind,
  type MusicFilter,
  type MusicKind,
  type MusicVideo,
  musicKindOf,
  songDisplayKindOf,
} from '../video/music';

/** The tabs, in the order the page shows them. */
export const MUSIC_TABS = ['songs', 'dance', 'shorts', 'karaoke'] as const;

export type MusicTab = (typeof MUSIC_TABS)[number];

/** `gain`: most views gained in the last 7 days first (#432). */
export type SongSort = 'new' | 'views' | 'gain';

/** The page's state in the URL. Absent fields are the defaults. */
export interface TalentMusicState {
  /** Absent: the first tab with videos (`songs` when there are any). */
  tab?: MusicTab;
  type?: MusicKind;
  mode?: StreamKind;
  /** Absent: newest first. */
  sort?: SongSort;
  q?: string;
}

/** The one tab a video is listed under. */
export function musicTabOf(video: MusicVideo): MusicTab {
  if (isShorts(video)) return 'shorts';
  if (isKaraoke(video)) return 'karaoke';
  if (isDance(video)) return 'dance';
  return 'songs';
}

export type MusicTabs = Record<MusicTab, MusicVideo[]>;

/**
 * Every video of theirs the page lists: their videos in the music catalog, plus
 * their karaoke streams outside it (tagged `singing_stream` only, #428), newest
 * first. The extras are all karaoke, so they land in 歌枠 or Shorts, never in 歌:
 * the song counts are the catalog's.
 */
export function talentMusicVideos(
  catalog: readonly MusicVideo[],
  karaoke: readonly MusicVideo[],
  talentId: string,
): MusicVideo[] {
  const own = catalog.filter((video) => video.participantIds.includes(talentId));
  const ids = new Set(own.map((video) => video.id));
  const extra = karaoke.filter((video) => !ids.has(video.id) && isKaraoke(video));
  return [...own, ...extra].sort(byNewest);
}

/** What a talent's page knows of each song they have a video of: key → song. */
export type TalentSongGroups = Map<
  string,
  {
    /** Their own videos of it. */
    videos: Pick<MusicVideo, 'id'>[];
    /** Everyone's videos of it. */
    total: number;
    spellings: Set<string>;
  }
>;

/**
 * The songs among `videos`, cut from the whole catalog's groups. A search of these finds
 * the same videos of theirs as a search of every song: a song they have no video of has
 * nothing to add to their list.
 */
export function talentSongGroups(
  groups: ReadonlyMap<string, SongGroup>,
  videos: readonly MusicVideo[],
): TalentSongGroups {
  const own = new Set(videos.map((video) => video.id));
  const songs: TalentSongGroups = new Map();
  for (const [key, group] of groups) {
    const theirs = group.videos.filter((video) => own.has(video.id)).map(({ id }) => ({ id }));
    if (theirs.length === 0) continue;
    songs.set(key, { videos: theirs, total: group.videos.length, spellings: group.spellings });
  }
  return songs;
}

/** Their videos, split into the tabs. Each list keeps the input's order. */
export function splitMusicTabs(videos: readonly MusicVideo[]): MusicTabs {
  const tabs: MusicTabs = { songs: [], dance: [], shorts: [], karaoke: [] };
  for (const video of videos) tabs[musicTabOf(video)].push(video);
  return tabs;
}

/** The header's numbers: songs only, and they add up. */
export interface SongCounts {
  songs: number;
  originals: number;
  covers: number;
}

export function songCounts(tabs: Pick<MusicTabs, 'songs'>): SongCounts {
  let originals = 0;
  for (const video of tabs.songs) if (musicKindOf(video.tags) === 'original') originals += 1;
  // A song is never a pure dance cover, so it is one of the two.
  return { songs: tabs.songs.length, originals, covers: tabs.songs.length - originals };
}

/**
 * The tabs to show: only those with videos, so 踊ってみた is there only when they
 * have one. The open tab is always shown.
 */
export function visibleTabs(tabs: MusicTabs, active: MusicTab): MusicTab[] {
  return MUSIC_TABS.filter((tab) => tab === active || tabs[tab].length > 0);
}

/**
 * The chosen tab when it has videos, else the first that has. A link to an empty
 * tab (`?tab=dance` for someone without dance covers, or an old `?karaoke=1`)
 * opens the list they do have.
 */
export function activeTab(tabs: MusicTabs, requested: MusicTab | undefined): MusicTab {
  if (requested && tabs[requested].length > 0) return requested;
  return MUSIC_TABS.find((tab) => tabs[tab].length > 0) ?? 'songs';
}

/**
 * Only the 歌 tab can be narrowed by kind. Elsewhere the badges can disagree with
 * the tags (a dance Short is tagged a cover but reads 踊ってみた), so a kind chip's
 * count wouldn't match what it shows.
 */
export function hasKindChips(tab: MusicTab): boolean {
  return tab === 'songs';
}

/**
 * The state the page shows: the tab {@link activeTab} opens, and no kind outside the
 * tab that has kind chips (an old `?tab=dance&type=cover` would filter with no chip
 * to clear it).
 */
export function resolveState(tabs: MusicTabs, requested: TalentMusicState): TalentMusicState {
  const tab = activeTab(tabs, requested.tab);
  return { ...requested, tab, type: hasKindChips(tab) ? requested.type : undefined };
}

/**
 * Where a tab's link goes. The open tab keeps the whole view, so choosing it again
 * changes nothing. Another tab keeps the search, solo/collab and the sort, and the
 * kind only if it has kind chips.
 */
export function tabLinkState(state: TalentMusicState, tab: MusicTab): TalentMusicState {
  if (tab === state.tab) return state;
  return {
    tab,
    type: hasKindChips(tab) ? state.type : undefined,
    mode: state.mode,
    sort: state.sort,
    q: state.q,
  };
}

/** A row's badge: its kind on the 歌 tab, and the tab's own name on the others. */
export type RowBadge = MusicDisplayKind | 'shorts' | 'karaoke';

export function rowBadgeOf(tab: MusicTab, video: MusicVideo): RowBadge {
  if (tab === 'shorts' || tab === 'karaoke') return tab;
  if (tab === 'dance') return 'dance';
  return songDisplayKindOf(video);
}

/**
 * Rows sent to the browser at once: the page sends the first batch, and
 * 「もっと見る」 past it asks for the next one only (`/{lang}/talents/[id]/music/rows`).
 */
export const ROWS_PER_LOAD = 96;

/** A batch's first row, from the URL: a whole, positive number of batches, or null. */
export function parseBatchStart(value: string | null | undefined): number | null {
  if (!value || !/^[1-9][0-9]{0,6}$/.test(value)) return null;
  const start = Number(value);
  return start % ROWS_PER_LOAD === 0 ? start : null;
}

/** A search is cut to this many characters: no song title is longer. */
export const MAX_QUERY_LENGTH = 100;

const isTab = (value: string | undefined): value is MusicTab =>
  (MUSIC_TABS as readonly string[]).includes(value ?? '');

/**
 * Read the URL. Links from before #428 still work: `?shorts=only|include` opens
 * the Shorts tab and `?karaoke=1` the 歌枠 tab. The talent page's songs button
 * still writes these. `?page=` and `?branch=` are dropped.
 */
export function parseTalentMusicParams(params: RawSearchParams): TalentMusicState {
  const state: TalentMusicState = {};
  const tab = first(params.tab);
  if (tab !== 'songs' && isTab(tab)) state.tab = tab;
  else if (tab === undefined) {
    const shorts = first(params.shorts);
    if (shorts === 'only' || shorts === 'include') state.tab = 'shorts';
    else if (first(params.karaoke) === '1') state.tab = 'karaoke';
  }
  const type = first(params.type);
  if (type === 'cover' || type === 'original') state.type = type;
  const mode = first(params.mode);
  if (mode === 'solo' || mode === 'collab') state.mode = mode;
  const sort = first(params.sort);
  if (sort === 'views' || sort === 'gain') state.sort = sort;
  const q = first(params.q)?.trim();
  if (q) state.q = Array.from(q).slice(0, MAX_QUERY_LENGTH).join('').trim();
  return state;
}

/** The state's non-default params, in a fixed order. `songs` is the default tab. */
export function talentMusicParams(state: TalentMusicState): [string, string][] {
  const params: [string, string][] = [];
  if (state.tab && state.tab !== 'songs') params.push(['tab', state.tab]);
  if (state.type) params.push(['type', state.type]);
  if (state.mode) params.push(['mode', state.mode]);
  if (state.sort === 'views' || state.sort === 'gain') params.push(['sort', state.sort]);
  const q = state.q?.trim();
  if (q) params.push(['q', q]);
  return params;
}

export function talentMusicHref(basePath: string, state: TalentMusicState = {}): string {
  const query = new URLSearchParams(talentMusicParams(state)).toString();
  return `${basePath}${query ? `?${query}` : ''}`;
}

/** How many videos each chip would show, given the rest of the state. */
export interface SongChipCounts {
  /** Neither kind nor solo/collab chosen. */
  all: number;
  type: Record<MusicKind, number>;
  mode: Record<StreamKind, number>;
}

export interface SongList {
  /** Filtered and sorted. */
  items: MusicVideo[];
  chips: SongChipCounts;
}

/** Inside a tab, Shorts and karaoke are already settled: let them all through. */
const inTab = (state: TalentMusicState): MusicFilter => ({
  q: state.q,
  type: state.type,
  mode: state.mode,
  shorts: 'include',
  karaoke: true,
});

const byNewest = (a: MusicVideo, b: MusicVideo): number =>
  b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id);

const byOldest = (a: MusicVideo, b: MusicVideo): number =>
  a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id);

/**
 * Most viewed first; a tie, and the hidden counts at the end, go oldest first. The
 * same order as the talent page's most viewed songs (`buildTopSongs`).
 */
const byViews = (a: MusicVideo, b: MusicVideo): number => {
  if (a.viewCount === null || b.viewCount === null) {
    if (a.viewCount !== b.viewCount) return a.viewCount === null ? 1 : -1;
    return byOldest(a, b);
  }
  return b.viewCount - a.viewCount || byOldest(a, b);
};

/**
 * Most views gained in the last 7 days first (#432). A song with no gain (no record 7 days
 * ago) goes after every song with one, a 0 included; ties go by {@link byViews}.
 */
const byGain =
  (gains: SongGains) =>
  (a: MusicVideo, b: MusicVideo): number => {
    const ga = gainOf(gains, a.id);
    const gb = gainOf(gains, b.id);
    if (ga === null || gb === null) {
      if (ga !== gb) return ga === null ? 1 : -1;
      return byViews(a, b);
    }
    return gb - ga || byViews(a, b);
  };

/**
 * One tab's list and chip counts. A search matches titles, tags, names and, through
 * `songVideoIds`, every video of a song it finds (the same rules as `/music`). `gains`
 * (views in the last 7 days, by id) order the `gain` sort.
 */
export function buildSongList(
  videos: readonly MusicVideo[],
  state: TalentMusicState,
  roster: readonly Talent[],
  songVideoIds: ReadonlySet<string>,
  gains: SongGains = {},
): SongList {
  const filter = inTab(state);
  const items = filterMusicItems(videos, filter, roster, songVideoIds).sort(
    state.sort === 'views' ? byViews : state.sort === 'gain' ? byGain(gains) : byNewest,
  );
  const counts = buildFacetCounts(videos, filter, roster, songVideoIds);
  const all = filterMusicItems(
    videos,
    { ...filter, type: undefined, mode: undefined },
    roster,
    songVideoIds,
  ).length;
  return { items, chips: { all, type: counts.type, mode: counts.mode } };
}

const JAPAN_YEAR = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Tokyo' });

/** The year a video came out, in Japan. */
export function japanYearOf(iso: string): number {
  return Number(JAPAN_YEAR.format(new Date(iso)));
}

export interface YearGroup<T> {
  year: number;
  /** All of that year's videos in the list, shown or not. */
  items: T[];
}

export interface YearBatch<T> {
  year: number;
  /** The year's videos in this batch. */
  items: T[];
  /** All of that year's videos in the list, in this batch or not. */
  total: number;
}

/**
 * Rows `[start, start + size)` of a newest-first list, cut by year, each year with
 * its full count. A year split across batches is in both, and the browser joins
 * them.
 */
export function batchByYear<T extends { startedAt: string }>(
  items: readonly T[],
  start: number,
  size: number,
): YearBatch<T>[] {
  const batch: YearBatch<T>[] = [];
  let index = 0;
  for (const group of groupByYear(items)) {
    const from = Math.max(start, index);
    const to = Math.min(start + size, index + group.items.length);
    if (from < to) {
      batch.push({
        year: group.year,
        items: group.items.slice(from - index, to - index),
        total: group.items.length,
      });
    }
    index += group.items.length;
  }
  return batch;
}

/** A newest-first list, cut by year (in Japan). */
export function groupByYear<T extends { startedAt: string }>(items: readonly T[]): YearGroup<T>[] {
  const groups: YearGroup<T>[] = [];
  for (const item of items) {
    const year = japanYearOf(item.startedAt);
    const last = groups.at(-1);
    if (last && last.year === year) last.items.push(item);
    else groups.push({ year, items: [item] });
  }
  return groups;
}

export type SongStepKind = 'debut' | 'first_original' | 'most_viewed' | 'latest_original';

export interface SongStep {
  video: MusicVideo;
  /** What it is, in a fixed order. One song can be several. */
  kinds: SongStepKind[];
}

const STEP_ORDER: readonly SongStepKind[] = [
  'debut',
  'first_original',
  'most_viewed',
  'latest_original',
];

/**
 * 歌のあゆみ: their first song, first original, most viewed song and latest
 * original, oldest first. A song that is several of these appears once. The
 * latest original is left out when it is also the first.
 */
export function buildSongSteps(songs: readonly MusicVideo[]): SongStep[] {
  if (songs.length === 0) return [];
  const oldest = [...songs].sort(byOldest);
  const originals = oldest.filter((video) => musicKindOf(video.tags) === 'original');
  const mostViewed = [...songs].filter((video) => video.viewCount !== null).sort(byViews)[0];

  const kinds = new Map<MusicVideo, Set<SongStepKind>>();
  const mark = (video: MusicVideo | undefined, kind: SongStepKind) => {
    if (!video) return;
    const set = kinds.get(video) ?? new Set<SongStepKind>();
    set.add(kind);
    kinds.set(video, set);
  };
  mark(oldest[0], 'debut');
  mark(originals[0], 'first_original');
  mark(mostViewed, 'most_viewed');
  if (originals.length > 1) mark(originals.at(-1), 'latest_original');

  return oldest
    .filter((video) => kinds.has(video))
    .map((video) => ({
      video,
      kinds: STEP_ORDER.filter((kind) => kinds.get(video)?.has(kind)),
    }));
}

/**
 * The pictures beside the header: their newest originals, then their newest other
 * songs. Four, two or one, so the grid has no gap.
 */
export function headerArtOf(songs: readonly MusicVideo[]): MusicVideo[] {
  const newest = [...songs].sort(byNewest);
  const picks = [
    ...newest.filter((video) => musicKindOf(video.tags) === 'original'),
    ...newest.filter((video) => musicKindOf(video.tags) !== 'original'),
  ];
  const size = picks.length >= 4 ? 4 : picks.length >= 2 ? 2 : picks.length;
  return picks.slice(0, size);
}

/** The newest songs from the whole catalog, for a page with none of its own. */
export function newestSongs(songs: readonly MusicVideo[], count: number): MusicVideo[] {
  return [...songs].sort(byNewest).slice(0, count);
}
