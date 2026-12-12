/**
 * Where a talent's activity is heading: each kind's share of their own videos,
 * year by year. Only ever compared with their own past, never with anyone else.
 *
 * A few videos make a share jump around, so years with little data show no
 * share, and the one-sentence summary needs several full enough years.
 */

import { japanCalendar, japanYear } from '../japan-year';
import type { CategoryTrendBucket } from '../tag/category-trends';
import type { StreamCategory } from '../tag/tags';

export const DIRECTION_GROUPS = ['music', 'game', 'chatting', 'shorts', 'other'] as const;
export type DirectionGroup = (typeof DIRECTION_GROUPS)[number];

const MEMBERS: Record<DirectionGroup, readonly StreamCategory[]> = {
  music: ['singing_stream', 'cover', 'original', 'dance'],
  game: ['game'],
  chatting: ['chatting'],
  shorts: ['shorts'],
  other: ['other', '3d', 'asmr'],
};

/** A year needs this many videos before its shares are shown. */
const MIN_SHARE = 10;
/** …and this many before it can be compared in the summary. */
const MIN_COMPARE = 30;
/** The summary compares at least this many years, counting the latest. */
const MIN_YEARS = 3;
/** The latest year must lead every other by this many percentage points. */
const MIN_LEAD = 1;
/** …and contain this many videos of that kind. */
const MIN_KIND = 10;
/** The latest year must reach July, so one season doesn't speak for all of it. */
const MIN_MONTH = 7;

export interface DirectionRow {
  group: DirectionGroup;
  /** One per year in `years`, 0–100. Null where there is too little data. */
  shares: (number | null)[];
  /** The tallest share, for this row's own scale. */
  max: number;
}

export interface TalentDirection {
  /** Every year from the first with any data to the newest with enough videos. */
  years: number[];
  /** The newest video in the last of `years`, ISO-8601: how far that year's data goes. */
  latestAt: string;
  rows: DirectionRow[];
  /** "The share of `group` is the highest since `since`", when that is clear. */
  highest: { group: DirectionGroup; since: number } | null;
}

/**
 * How a share is written, on the chart and in the talent's summary (#445): one
 * decimal, without the % sign, which each place sets itself.
 */
export function sharePercent(locale: string): Intl.NumberFormat {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

const countOf = (bucket: CategoryTrendBucket, group: DirectionGroup) =>
  MEMBERS[group].reduce((sum, category) => sum + bucket.counts[category], 0);

/**
 * @param yearly The talent's own videos per year (`buildCategoryTrends(…, 'year')`).
 * @param postedAt When each of those videos was posted, ISO-8601 in UTC, in any order.
 * @returns Null when no year has enough videos to describe.
 */
export function buildDirection(
  yearly: readonly CategoryTrendBucket[],
  postedAt: readonly string[],
): TalentDirection | null {
  const buckets = new Map(yearly.map((bucket) => [Number(bucket.key), bucket]));
  const first = Math.min(...buckets.keys());
  // A new year starts with few videos, so stop at the newest year with enough.
  const last = Math.max(
    ...yearly.filter((bucket) => bucket.total >= MIN_SHARE).map((bucket) => Number(bucket.key)),
  );
  // Later years aren't shown, so their videos must not date this one. Years are
  // Japan years, like the buckets (#309).
  const latestAt = postedAt
    .filter((at) => japanYear(Date.parse(at)) === last)
    .reduce((a, b) => (b > a ? b : a), '');
  // Also when no year has enough: `last` is then -Infinity, which no video matches.
  if (!latestAt) return null;

  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const shareIn = (year: number, group: DirectionGroup): number | null => {
    const bucket = buckets.get(year);
    if (!bucket || bucket.total < MIN_SHARE) return null;
    return (countOf(bucket, group) / bucket.total) * 100;
  };

  const rows = DIRECTION_GROUPS.map((group) => {
    const shares = years.map((year) => shareIn(year, group));
    return { group, shares, max: Math.max(0, ...shares.map((share) => share ?? 0)) };
  }).filter((row) => row.max > 0);

  return { years, latestAt, rows, highest: findHighest() };

  function findHighest(): TalentDirection['highest'] {
    // "From `since` on" would include later years, which have too few videos to compare.
    if (Math.max(...buckets.keys()) > last) return null;
    // Unbroken years back from the latest, so "since" skips nothing.
    const past: CategoryTrendBucket[] = [];
    for (let year = last - 1; ; year -= 1) {
      const bucket = buckets.get(year);
      if (!bucket || bucket.total < MIN_COMPARE) break;
      past.push(bucket);
    }
    const since = last - past.length;
    const latest = buckets.get(last);
    const month = japanCalendar(Date.parse(latestAt)).getUTCMonth() + 1;
    if (!latest || latest.total < MIN_COMPARE || last - since + 1 < MIN_YEARS) return null;
    if (month < MIN_MONTH) return null;

    for (const group of DIRECTION_GROUPS) {
      // "Other" mixes unrelated things, so a high share of it says nothing.
      // Shorts are counted by tag, and only when it is the video's first category tag.
      // Many real Shorts have no such tag, so their share can't back a claim like this.
      if (group === 'other' || group === 'shorts' || countOf(latest, group) < MIN_KIND) continue;
      // a/b − c/d ≥ MIN_LEAD/100, multiplied out: in whole numbers, so that a lead of
      // exactly MIN_LEAD isn't lost to rounding.
      const now = countOf(latest, group);
      const leads = past.every(
        (year) =>
          100 * (now * year.total - countOf(year, group) * latest.total) >=
          MIN_LEAD * latest.total * year.total,
      );
      if (leads) return { group, since };
    }
    return null;
  }
}
