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

/** How many streams one page of the list shows. */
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

const JAPAN_YEAR = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Tokyo' });

/** The year in Japan, where hololive streams. */
function japanYear(iso: string): number {
  return Number(JAPAN_YEAR.format(new Date(iso)));
}

/**
 * The pair's streams counted by one year (in Japan) and one host: what the database
 * groups them into, so only a few rows leave it however many streams there are.
 */
export interface PairBucket {
  year: number;
  host: PairHost;
  count: number;
  /** ISO-8601 of the oldest and the newest in the bucket. */
  firstAt: string;
  lastAt: string;
}

/** The numbers above the list (the count, by whose channel, by year) from the buckets. */
export function pairSummaryFromBuckets(buckets: readonly PairBucket[]): PairSummary {
  const byHost: Record<PairHost, number> = { first: 0, second: 0, others: 0 };
  const perYear = new Map<number, number>();
  let total = 0;
  let firstAt: string | null = null;
  let lastAt: string | null = null;

  for (const bucket of buckets) {
    total += bucket.count;
    byHost[bucket.host] += bucket.count;
    perYear.set(bucket.year, (perYear.get(bucket.year) ?? 0) + bucket.count);
    if (firstAt === null || bucket.firstAt < firstAt) firstAt = bucket.firstAt;
    if (lastAt === null || bucket.lastAt > lastAt) lastAt = bucket.lastAt;
  }

  const years: PairYear[] = [];
  const known = [...perYear.keys()];
  if (known.length > 0) {
    for (let year = Math.min(...known); year <= Math.max(...known); year += 1) {
      years.push({ year, count: perYear.get(year) ?? 0 });
    }
  }

  return { total, byHost, years, firstAt, lastAt };
}

/**
 * The same numbers from the streams themselves, in the same buckets: what the database
 * read does, for tests and stories.
 */
export function buildPairSummary(facts: readonly PairStreamFact[], pair: TalentPair): PairSummary {
  const buckets = new Map<string, PairBucket>();
  for (const fact of facts) {
    const year = japanYear(fact.startedAt);
    const host = pairHostOf(fact.hostId, pair);
    const key = `${year}:${host}`;
    const bucket = buckets.get(key);
    if (!bucket) {
      buckets.set(key, { year, host, count: 1, firstAt: fact.startedAt, lastAt: fact.startedAt });
      continue;
    }
    bucket.count += 1;
    if (fact.startedAt < bucket.firstAt) bucket.firstAt = fact.startedAt;
    if (fact.startedAt > bucket.lastAt) bucket.lastAt = fact.startedAt;
  }
  return pairSummaryFromBuckets([...buckets.values()]);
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
