/**
 * Two talents and the streams they were both in (#400): the page at
 * `/talents/[talentId]/with/[partnerId]` that the talent page's collaborators link to.
 *
 * **One counting rule.** A stream counts for a pair when both talents are among its
 * participants (`stream_participants`), whoever hosted it. That is the rule
 * `buildTalentProfile` uses for a collaborator's count on the talent page, so the
 * page's 「640回」 and the length of this list are the same number
 * (`talent-pair.test.ts` proves it on one dataset).
 *
 * **One URL per pair.** The two ids are in code-unit order (`'hoshimachi-suisei'`
 * before `'miko'`). The order needs nothing from the database, so `src/proxy.ts` can
 * send the swapped URL a real 308 before rendering, and a cached permanent redirect
 * can never point the other way later. The page takes the colours of the first.
 *
 * Pure and framework-free, like every `src/domain` module.
 */

/** The shape Next.js delivers after `await searchParams`. */
export type RawPairSearchParams = Record<string, string | string[] | undefined>;

/** How many streams one page of the list shows. */
export const PAIR_PAGE_SIZE = 30;

/** `?host=others`: streams on a third person's channel. */
export const OTHERS_HOST = 'others';

/** Whose channel a stream was on: either talent of the pair, or someone else's. */
export type PairHost = 'first' | 'second' | 'others';

/** A pair's two ids, in the canonical order. */
export interface TalentPair {
  first: string;
  second: string;
}

/** Only what the list's numbers need: which stream, whose channel, and when. */
export interface PairStreamFact {
  id: string;
  hostId: string;
  /** ISO-8601. */
  startedAt: string;
}

export interface PairYear {
  /** In Japan. */
  year: number;
  count: number;
}

export interface PairSummary {
  /** Streams they were both in. The same number as the talent page's collaborator count. */
  total: number;
  /** The same streams, by whose channel they were on. Adds up to `total`. */
  byHost: Record<PairHost, number>;
  /** Every year from the first to the last, in Japan, with the years without any as 0. */
  years: PairYear[];
  /** ISO-8601 of the oldest and the newest, or null when there are none. */
  firstAt: string | null;
  lastAt: string | null;
}

/** The list's URL state. `host` null is every stream. */
export interface PairQuery {
  host: PairHost | null;
  page: number;
}

/** Whether `[first, second]` is the URL's order: code-unit order, never the same id twice. */
export function isCanonicalPair(first: string, second: string): boolean {
  return first < second;
}

/** The pair in its URL order, whichever way round it is given. */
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

const JAPAN_YEAR = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Tokyo' });

/** The year in Japan, where hololive streams. */
function japanYear(iso: string): number {
  return Number(JAPAN_YEAR.format(new Date(iso)));
}

/** The numbers above the list: the count, by whose channel, and by year. */
export function buildPairSummary(facts: readonly PairStreamFact[], pair: TalentPair): PairSummary {
  const byHost: Record<PairHost, number> = { first: 0, second: 0, others: 0 };
  const perYear = new Map<number, number>();
  let firstAt: string | null = null;
  let lastAt: string | null = null;

  for (const fact of facts) {
    byHost[pairHostOf(fact.hostId, pair)] += 1;
    const year = japanYear(fact.startedAt);
    perYear.set(year, (perYear.get(year) ?? 0) + 1);
    if (firstAt === null || fact.startedAt < firstAt) firstAt = fact.startedAt;
    if (lastAt === null || fact.startedAt > lastAt) lastAt = fact.startedAt;
  }

  const years: PairYear[] = [];
  if (firstAt !== null && lastAt !== null) {
    for (let year = japanYear(firstAt); year <= japanYear(lastAt); year += 1) {
      years.push({ year, count: perYear.get(year) ?? 0 });
    }
  }

  return { total: facts.length, byHost, years, firstAt, lastAt };
}

/**
 * Newest first, like the talent page's recent videos; the id (A→Z) settles two at the
 * same time, so pages never overlap.
 */
export function compareNewestFirst(a: PairStreamFact, b: PairStreamFact): number {
  if (a.startedAt !== b.startedAt) return a.startedAt < b.startedAt ? 1 : -1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/** The streams the `host` filter keeps, in the order given. */
export function filterPairStreams<T extends PairStreamFact>(
  facts: readonly T[],
  pair: TalentPair,
  host: PairHost | null,
): T[] {
  if (host === null) return [...facts];
  return facts.filter((fact) => pairHostOf(fact.hostId, pair) === host);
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
