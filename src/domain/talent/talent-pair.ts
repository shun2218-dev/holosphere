/**
 * Two talents and the streams they were both in (#400): the page at
 * `/talents/[talentId]/with/[partnerId]` that the talent page's collaborators link to.
 *
 * **One counting rule.** A video counts for a pair when both talents are among its
 * participants (`stream_participants`), whoever hosted it. Those videos are grouped
 * into sessions (#426, `collab/collab-sessions.ts`): one event streamed from several
 * channels is one, and Shorts are counted apart. That is what `buildTalentProfile`
 * does for a collaborator on the talent page, so the page's 「359回」 and this page's
 * count are the same number (`talent-pair.test.ts` proves it on one dataset). The
 * list has one row per session too (#430): its main video, with the other channels'
 * videos of it (ほかの視点) under it. Shorts are listed apart, as videos (本).
 *
 * **Either order.** The URL's first id is the person whose page you came from: their
 * name first, the page in their colours, the way back to them (owner, 2026-12-03).
 * Both orders show the same streams and numbers, read once per pair in code-unit
 * order (`canonicalPair`), and name that order as the canonical URL, so search
 * engines see one page.
 *
 * Pure and framework-free, like every `src/domain` module.
 */

/** The shape Next.js delivers after `await searchParams`. */
export type RawPairSearchParams = Record<string, string | string[] | undefined>;

/** How many sessions one page of the list shows. */
export const PAIR_PAGE_SIZE = 30;

/**
 * A pair with this many sessions or fewer gets the plain list (owner, #425): no sort,
 * filter, first collab or most watched. The list is all there is.
 */
export const SMALL_PAIR_MAX = 3;

/** How many Shorts the strip shows before 「すべて見る」. */
export const PAIR_SHORTS_PREVIEW = 6;

/** `?sort=`: newest first (the default: no param), oldest first, or most watched. */
export type PairSort = 'newest' | 'oldest' | 'views';

export const PAIR_SORTS: readonly PairSort[] = ['newest', 'oldest', 'views'];

/** `?shorts=all`: every Short, not only the strip's first few. */
export const ALL_SHORTS = 'all';

/** `?host=others`: streams on a third person's channel. */
export const OTHERS_HOST = 'others';

/** Whose channel a stream was on: either talent of the pair, or someone else's. */
export type PairHost = 'first' | 'second' | 'others';

/** A pair's two ids, in the URL's order: whose page you came from first. */
export interface TalentPair {
  first: string;
  second: string;
}

/** What the numbers and the list need: the video, whose channel, when, how long, its title. */
export interface PairStreamFact {
  id: string;
  hostId: string;
  /** ISO-8601. */
  startedAt: string;
  /** Minutes; 0 is not known. */
  durationMin: number;
  tags: readonly string[];
  /** Its event hashtags widen the window that joins views of one session. */
  title: string;
  /** YouTube's view count, or null (or left out) when it isn't known. */
  views?: number | null;
}

export interface PairYear {
  /** In Japan. */
  year: number;
  /** Sessions whose first video started that year. */
  count: number;
}

export interface PairSummary {
  /**
   * Sessions they were both in (回), Shorts left out: the talent page's collaborator
   * count, and the list's length.
   */
  total: number;
  /** Every video they were both in (本), Shorts included. */
  videos: number;
  /** Of `videos`, the Shorts. */
  shorts: number;
  /**
   * Sessions with a video on that channel (回): the filters' counts. A session streamed
   * from both their channels is under both (owner, 2026-12-04), so these can add up to
   * more than `total`.
   */
  byHost: Record<PairHost, number>;
  /**
   * Sessions by year, every year from the first to the last, in Japan, with the years
   * without any as 0.
   */
  years: PairYear[];
  /** ISO-8601 of the oldest and the newest video, or null when there are none. */
  firstAt: string | null;
  lastAt: string | null;
}

/** The list's URL state. `host` null is every session. */
export interface PairQuery {
  host: PairHost | null;
  sort: PairSort;
  page: number;
  /** `?shorts=all`: every Short in the strip. */
  allShorts: boolean;
}

/** One of the pair's videos, as the page shows it. */
export interface PairVideo {
  /** YouTube video id: the picture comes from it (zero API quota). */
  id: string;
  title: string;
  /** Whose channel it is on (`talents.id`). */
  hostId: string;
  /** ISO-8601. */
  startedAt: string;
  /** Minutes; 0 or less is not known. */
  durationMin: number;
  /** YouTube's view count from the metrics sweep, or null when it isn't known. */
  views: number | null;
}

/**
 * Everything the page shows for a pair, read once per pair: the numbers, the sessions
 * (each its videos oldest first) and the Shorts (newest first).
 */
export interface PairData {
  summary: PairSummary;
  sessions: PairVideo[][];
  shorts: PairVideo[];
}

/** One row of the list: a session's main video, and its other channels' videos. */
export interface PairSessionRow {
  video: PairVideo;
  /** The session's other views (ほかの視点), oldest first. */
  others: PairVideo[];
}

/** One page of the list, for a filter and an order. */
export interface PairPage {
  /** How many sessions the filter keeps: `summary.total`, or one of `summary.byHost`. */
  filteredCount: number;
  /** The page shown: the one asked for, clamped to the last. */
  page: number;
  totalPages: number;
  rows: PairSessionRow[];
}

/** The pair in code-unit order, whichever way round it is given: one cache entry, one canonical URL. */
export function canonicalPair(one: string, other: string): TalentPair {
  return one < other ? { first: one, second: other } : { first: other, second: one };
}

/** The counting rule: both are participants of the stream, whoever hosted it. */
export function sharesStream(participantIds: readonly string[], one: string, other: string) {
  return one !== other && participantIds.includes(one) && participantIds.includes(other);
}

/** Whose channel `hostId` is, for this pair. */
export function pairHostOf(hostId: string, pair: TalentPair): PairHost {
  if (hostId === pair.first) return 'first';
  if (hostId === pair.second) return 'second';
  return 'others';
}

/** The other one's host: the pair the other way round. */
export function mirrorPairHost(host: PairHost): PairHost {
  if (host === 'first') return 'second';
  if (host === 'second') return 'first';
  return 'others';
}

/** The numbers for the pair the other way round: the same, with first and second swapped. */
export function mirrorPairSummary(summary: PairSummary): PairSummary {
  return {
    ...summary,
    byHost: {
      first: summary.byHost.second,
      second: summary.byHost.first,
      others: summary.byHost.others,
    },
  };
}

/** Pages for `count` sessions; at least one, so an empty list still has a page 1. */
export function pairPageCount(count: number): number {
  return Math.max(1, Math.ceil(count / PAIR_PAGE_SIZE));
}

/** A small pair gets the plain list: no sort, filter or highlights. */
export function isSmallPair(summary: Pick<PairSummary, 'total'>): boolean {
  return summary.total <= SMALL_PAIR_MAX;
}

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/**
 * `?host=`, `?sort=`, `?page=` and `?shorts=`. `host` is one of the two ids or
 * `others`; anything else is every session. `sort` is `oldest` or `views`; anything
 * else is newest first. A page that isn't a whole number of 1 or more is page 1; a
 * page past the end is clamped later, once the count is known.
 */
export function parsePairSearchParams(
  searchParams: RawPairSearchParams,
  pair: TalentPair,
): PairQuery {
  const rawHost = first(searchParams.host);
  const host: PairHost | null =
    rawHost === pair.first
      ? 'first'
      : rawHost === pair.second
        ? 'second'
        : rawHost === OTHERS_HOST
          ? 'others'
          : null;
  const rawSort = first(searchParams.sort);
  const sort: PairSort = rawSort === 'oldest' || rawSort === 'views' ? rawSort : 'newest';
  const rawPage = Number(first(searchParams.page));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  return { host, sort, page, allShorts: first(searchParams.shorts) === ALL_SHORTS };
}

/** The `?host=` value for a filter. */
export function pairHostParam(host: PairHost, pair: TalentPair): string {
  if (host === 'first') return pair.first;
  if (host === 'second') return pair.second;
  return OTHERS_HOST;
}

/** Whose channels a session's videos are on, for this pair. */
export function sessionHosts(session: readonly PairVideo[], pair: TalentPair): Set<PairHost> {
  return new Set(session.map((video) => pairHostOf(video.hostId, pair)));
}

/**
 * The video a session's row shows. Under a filter, that channel's video. Otherwise
 * the first one's (whose page you came from), then the second one's, then the
 * session's first (owner, 2026-12-04).
 */
export function mainVideo(
  session: readonly PairVideo[],
  pair: TalentPair,
  host: PairHost | null = null,
): PairVideo {
  const order: PairHost[] = host ? [host, 'first', 'second'] : ['first', 'second'];
  for (const wanted of order) {
    const found = session.find((video) => pairHostOf(video.hostId, pair) === wanted);
    if (found) return found;
  }
  return session[0];
}

/** A session as a row: its main video, and the rest in the session's order. */
export function sessionRow(
  session: readonly PairVideo[],
  pair: TalentPair,
  host: PairHost | null = null,
): PairSessionRow {
  const video = mainVideo(session, pair, host);
  return { video, others: session.filter((other) => other !== video) };
}

/** Milliseconds, or NaN when the start can't be read. */
const startOf = (video: PairVideo) => Date.parse(video.startedAt);

/** By start, `direction` 1 oldest first, -1 newest first; an unreadable start always last. */
const byStart = (direction: 1 | -1) => (a: PairSessionRow, b: PairSessionRow) => {
  const at = startOf(a.video);
  const bt = startOf(b.video);
  if (Number.isNaN(at) || Number.isNaN(bt)) {
    return Number(Number.isNaN(at)) - Number(Number.isNaN(bt));
  }
  return (at - bt) * direction || a.video.id.localeCompare(b.video.id);
};

const COMPARE: Record<PairSort, (a: PairSessionRow, b: PairSessionRow) => number> = {
  newest: byStart(-1),
  oldest: byStart(1),
  // The row's own video's count: the number the row shows. Not known goes last.
  views: (a, b) => (b.video.views ?? -1) - (a.video.views ?? -1) || byStart(-1)(a, b),
};

/**
 * One page of the list: the sessions the filter keeps (a session with videos on both
 * channels is under both), as rows, in the order asked for, `PAIR_PAGE_SIZE` at a
 * time. The page is clamped to the last.
 */
export function selectPairPage(
  sessions: readonly (readonly PairVideo[])[],
  pair: TalentPair,
  query: Pick<PairQuery, 'host' | 'sort' | 'page'>,
): PairPage {
  const { host } = query;
  const kept =
    host === null ? sessions : sessions.filter((session) => sessionHosts(session, pair).has(host));
  const rows = kept.map((session) => sessionRow(session, pair, host)).sort(COMPARE[query.sort]);
  const totalPages = pairPageCount(rows.length);
  const page = Math.min(Math.max(1, Math.trunc(query.page) || 1), totalPages);
  return {
    filteredCount: rows.length,
    page,
    totalPages,
    rows: rows.slice((page - 1) * PAIR_PAGE_SIZE, page * PAIR_PAGE_SIZE),
  };
}

/**
 * The first session (the one whose earliest video is the oldest), as a row; null when
 * there is none or no start can be read.
 */
export function firstSessionRow(
  sessions: readonly (readonly PairVideo[])[],
  pair: TalentPair,
): PairSessionRow | null {
  let best: readonly PairVideo[] | null = null;
  let bestStart = Number.POSITIVE_INFINITY;
  for (const session of sessions) {
    const start = Math.min(...session.map(startOf).filter((ms) => !Number.isNaN(ms)));
    if (start < bestStart) {
      best = session;
      bestStart = start;
    }
  }
  return best ? sessionRow(best, pair) : null;
}

/**
 * The most watched video of the pair's sessions (Shorts apart), or null when no count
 * is known. A tie goes to the older one.
 */
export function mostWatchedVideo(sessions: readonly (readonly PairVideo[])[]): PairVideo | null {
  let best: PairVideo | null = null;
  for (const video of sessions.flat()) {
    if (video.views === null) continue;
    if (
      best === null ||
      best.views === null ||
      video.views > best.views ||
      (video.views === best.views && startOf(video) < startOf(best))
    ) {
      best = video;
    }
  }
  return best;
}
