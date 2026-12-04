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
 * list below still has one row per video (本).
 *
 * **Either order.** The URL's first id is the person whose page you came from: their
 * name first, the page in their colours, the way back to them (owner, 2026-12-03).
 * Both orders show the same streams and numbers, read once per pair in code-unit
 * order (`canonicalPair`), and name that order as the canonical URL, so search
 * engines see one page.
 *
 * Pure and framework-free, like every `src/domain` module.
 */

import { groupSessions, isCollabShort } from '../collab/collab-sessions';
import { japanYear as japanYearOf } from '../japan-year';

/** The shape Next.js delivers after `await searchParams`. */
export type RawPairSearchParams = Record<string, string | string[] | undefined>;

/** How many videos one page of the list shows. */
export const PAIR_PAGE_SIZE = 30;

/** `?host=others`: streams on a third person's channel. */
export const OTHERS_HOST = 'others';

/** Whose channel a stream was on: either talent of the pair, or someone else's. */
export type PairHost = 'first' | 'second' | 'others';

/** A pair's two ids, in the URL's order: whose page you came from first. */
export interface TalentPair {
  first: string;
  second: string;
}

/** Only what the numbers need: which video, whose channel, when, how long, and its title. */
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
   * count.
   */
  total: number;
  /** Every video they were both in (本), Shorts included: the list's length. */
  videos: number;
  /** Of `videos`, the Shorts. */
  shorts: number;
  /** The videos, by whose channel they were on. Adds up to `videos`. */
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

/** The list's URL state. `host` null is every stream. */
export interface PairQuery {
  host: PairHost | null;
  page: number;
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

/**
 * The numbers above the list (sessions, videos, Shorts, by whose channel, by year) from
 * the pair's videos: what the database read hands over, and what tests and stories use.
 */
export function buildPairSummary(facts: readonly PairStreamFact[], pair: TalentPair): PairSummary {
  const byHost: Record<PairHost, number> = { first: 0, second: 0, others: 0 };
  let shorts = 0;
  let firstAt: string | null = null;
  let lastAt: string | null = null;
  let firstMs = Number.POSITIVE_INFINITY;
  let lastMs = Number.NEGATIVE_INFINITY;
  for (const fact of facts) {
    byHost[pairHostOf(fact.hostId, pair)] += 1;
    if (isCollabShort(fact)) shorts += 1;
    const ms = Date.parse(fact.startedAt);
    if (Number.isNaN(ms)) continue;
    if (ms < firstMs) {
      firstMs = ms;
      firstAt = fact.startedAt;
    }
    if (ms > lastMs) {
      lastMs = ms;
      lastAt = fact.startedAt;
    }
  }

  // Every video has both of them, so the two are the participants grouping compares.
  const people = [pair.first, pair.second];
  const sessions = groupSessions(facts.map((fact) => ({ ...fact, participantIds: people })));
  const perYear = new Map<number, number>();
  for (const session of sessions) {
    const year = japanYearOf(Date.parse(session[0].startedAt));
    if (!Number.isNaN(year)) perYear.set(year, (perYear.get(year) ?? 0) + 1);
  }
  const years: PairYear[] = [];
  const known = [...perYear.keys()];
  if (known.length > 0) {
    for (let year = Math.min(...known); year <= Math.max(...known); year += 1) {
      years.push({ year, count: perYear.get(year) ?? 0 });
    }
  }

  return {
    total: sessions.length,
    videos: facts.length,
    shorts,
    byHost,
    years,
    firstAt,
    lastAt,
  };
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

/** Pages for `count` streams; at least one, so an empty list still has a page 1. */
export function pairPageCount(count: number): number {
  return Math.max(1, Math.ceil(count / PAIR_PAGE_SIZE));
}

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/**
 * `?host=` and `?page=`. `host` is one of the two ids or `others`; anything else is
 * every stream. A page that isn't a whole number of 1 or more is page 1; a page
 * past the end is clamped later, once the count is known.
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
  const rawPage = Number(first(searchParams.page));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  return { host, page };
}

/** The `?host=` value for a filter. */
export function pairHostParam(host: PairHost, pair: TalentPair): string {
  if (host === 'first') return pair.first;
  if (host === 'second') return pair.second;
  return OTHERS_HOST;
}
