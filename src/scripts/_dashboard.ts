/**
 * Dashboard rollup accumulators (issue #190) — the nightly precompute behind the three
 * boards that used to derive themselves from the **whole `streams` table on every
 * request**: the category trends (`/tags`), the cross-branch collaboration matrix and the
 * airtime leaderboard (`/talents?view=activity`).
 *
 * Like `_associations.ts`, these are **pure and framework-free** — no DB, no I/O — and are
 * shaped as `create* → accumulate* → finalize*` folds so the nightly job
 * (`refresh-analytics.ts`) can feed them from its single keyset scan and keep memory
 * nearly flat. The running state is small: a bucket table per granularity, the collab
 * videos the branch matrix groups into sessions (#426), and two integers per talent.
 *
 * **Equivalence is the contract.** Each `finalize*` must return exactly what the pure
 * request-time builder returned for the same streams — `buildCategoryTrends`,
 * `buildBranchMatrixByYear`, and (via {@link airtimeLeaderboardFromTotals})
 * `buildAirtimeLeaderboard`. `_dashboard.test.ts` asserts that equality over the fixture
 * dataset, so a change to a builder that is not mirrored here fails CI rather than silently
 * shipping a dashboard whose numbers moved.
 *
 * **No display fields are stored.** The airtime payload carries `talentId` + the two
 * totals and nothing else: names are localized per request and brand colors live on the
 * roster, so baking them into a nightly snapshot would serve stale — and, for the
 * name-based tiebreak, locale-frozen — output. The page re-ranks the totals against the
 * live roster (`airtimeLeaderboardFromTotals`), which is ~90 rows of work.
 */

import { videoOwnerIds } from '@/data/shared-channel';
import {
  type BranchMatrixByYear,
  type BranchMatrixVideo,
  branchMatrixFromCollabs,
  branchOfRoster,
} from '@/domain/branch/branch-matrix';
import { bucketKey, bucketStart, type Granularity } from '@/domain/buckets';
import { isCollabShort } from '@/domain/collab/collab-sessions';
import { japanYear } from '@/domain/japan-year';
import {
  type CategoryTrendBucket,
  type CategoryTrends,
  primaryCategory,
} from '@/domain/tag/category-trends';
import { STREAM_CATEGORIES, type StreamCategory } from '@/domain/tag/tags';
import type { AirtimeTotals } from '@/domain/talent/leaderboard';
import type { BranchId, GenerationId, StreamKind } from '@/domain/types';

/**
 * One scanned stream, reduced to the columns these rollups consume. Deliberately
 * *not* the domain `Stream`: the nightly scan never materializes descriptions, and only
 * the branch matrix keeps titles, of the collabs it groups.
 */
export interface DashboardStream {
  id: string;
  /** Its hashtags help join one event's views into one session (#426). */
  title: string;
  hostId: string;
  /** Stream start; an invalid date is skipped exactly as the pure builders skip it. */
  startedAt: Date;
  durationMin: number;
  kind: StreamKind;
  tags: string[];
  /** Everyone on the stream, including the host (matches `Stream.participantIds`). */
  participantIds: string[];
}

/** The roster fields the branch matrix needs (id → branch, via generation). */
export interface RosterMember {
  id: string;
  generation: GenerationId;
}

// --------------------------------------------------------------------------
// category_trends — stream mix over time, per granularity
// --------------------------------------------------------------------------

function zeroRecord(): Record<StreamCategory, number> {
  return Object.fromEntries(STREAM_CATEGORIES.map((c) => [c, 0])) as Record<StreamCategory, number>;
}

/** Running bucket table for one granularity (mirrors `buildCategoryTrends`'s locals). */
export interface CategoryTrendsAccumulator {
  granularity: Granularity;
  buckets: Map<string, CategoryTrendBucket>;
  present: Set<StreamCategory>;
}

export function createCategoryTrendsAccumulator(
  granularity: Granularity,
): CategoryTrendsAccumulator {
  return { granularity, buckets: new Map(), present: new Set() };
}

/**
 * Fold one stream into its bucket. A stream with an unparseable `startedAt` is skipped
 * (as in `buildCategoryTrends`), and negative durations are clamped to 0 so a bad row
 * can never subtract airtime.
 */
export function accumulateCategoryTrends(
  acc: CategoryTrendsAccumulator,
  stream: DashboardStream,
): void {
  const time = stream.startedAt.getTime();
  if (Number.isNaN(time)) return;

  const start = bucketStart(stream.startedAt, acc.granularity);
  const key = bucketKey(start, acc.granularity);
  const category = primaryCategory(stream);
  const minutes = Math.max(0, stream.durationMin);
  acc.present.add(category);

  let bucket = acc.buckets.get(key);
  if (!bucket) {
    bucket = {
      key,
      start: start.toISOString(),
      total: 0,
      totalMinutes: 0,
      counts: zeroRecord(),
      minutes: zeroRecord(),
    };
    acc.buckets.set(key, bucket);
  }

  bucket.total += 1;
  bucket.totalMinutes += minutes;
  bucket.counts[category] += 1;
  bucket.minutes[category] += minutes;
}

/** Sort the buckets and derive the y-scales — the tail of `buildCategoryTrends`. */
export function finalizeCategoryTrends(acc: CategoryTrendsAccumulator): CategoryTrends {
  const ordered = Array.from(acc.buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
  return {
    granularity: acc.granularity,
    categories: STREAM_CATEGORIES.filter((c) => acc.present.has(c)),
    buckets: ordered,
    maxTotalStreams: ordered.reduce((m, b) => Math.max(m, b.total), 0),
    maxTotalMinutes: ordered.reduce((m, b) => Math.max(m, b.totalMinutes), 0),
  };
}

/**
 * The `'category_trends'` snapshot payload — all three granularities the chart offers,
 * prebuilt so the page never re-aggregates. A `type` (not an `interface`) so it carries an
 * implicit index signature and is assignable to the jsonb column's `Record<string, unknown>`.
 */
export type CategoryTrendsPayload = {
  /** Self-describing metric id for consumers. */
  metric: 'category_trends';
  week: CategoryTrends;
  month: CategoryTrends;
  year: CategoryTrends;
};

// --------------------------------------------------------------------------
// branch_matrix — cross-branch collaboration density, all-time + per year
// --------------------------------------------------------------------------

/**
 * The running state: the years observed and the collab videos that may count. Cell
 * values only reach the payload — no talent ever appears in it, which is what keeps this
 * board a *branch* view rather than a per-talent ranking.
 *
 * Unlike the other folds this one keeps rows: counting sessions (#426) groups one
 * event's videos from several channels, which needs them side by side, and the scan
 * walks by id, not by time. Only collab videos that are not Shorts and count in some
 * cell are kept, with the few fields grouping reads, so it is a fraction of the table.
 */
export interface BranchMatrixAccumulator {
  branchOf: Map<string, BranchId>;
  years: Set<number>;
  collabs: BranchMatrixVideo[];
}

export function createBranchMatrixAccumulator(
  roster: readonly RosterMember[],
): BranchMatrixAccumulator {
  return { branchOf: branchOfRoster(roster), years: new Set(), collabs: [] };
}

/** Two or more participants the roster knows: the least a collab needs to count in a cell. */
function countsInSomeCell(stream: DashboardStream, branchOf: Map<string, BranchId>): boolean {
  let known = 0;
  for (const id of new Set(stream.participantIds)) {
    if (branchOf.has(id)) known += 1;
    if (known >= 2) return true;
  }
  return false;
}

/**
 * Fold one stream in. **Every** dated stream opens its year (the year filter's chips come
 * from the observed years, not from the years that happen to contain a collab, so a year
 * of solo-only streams still appears — as an honest all-zero matrix). A collab is kept for
 * {@link finalizeBranchMatrix} to group, exactly as `buildBranchMatrixByYear` would see it.
 */
export function accumulateBranchMatrix(
  acc: BranchMatrixAccumulator,
  stream: DashboardStream,
): void {
  // The year in Japan, exactly as `buildBranchMatrixByYear` and the share of collabs (#418).
  const year = japanYear(stream.startedAt.getTime());
  if (!Number.isNaN(year)) acc.years.add(year);

  if (stream.kind !== 'collab') return;
  if (isCollabShort(stream)) return; // in no session
  if (!countsInSomeCell(stream, acc.branchOf)) return;
  const time = stream.startedAt.getTime();
  acc.collabs.push({
    id: stream.id,
    hostId: stream.hostId,
    // An unreadable date stays unreadable, so grouping treats it as the builder does.
    startedAt: Number.isNaN(time) ? '' : stream.startedAt.toISOString(),
    durationMin: stream.durationMin,
    participantIds: stream.participantIds,
    tags: stream.tags,
    title: stream.title,
    kind: stream.kind,
  });
}

/** Group the kept collabs into sessions and count them: the builder's own code. */
export function finalizeBranchMatrix(acc: BranchMatrixAccumulator): BranchMatrixByYear {
  return branchMatrixFromCollabs(acc.branchOf, acc.collabs, acc.years);
}

/**
 * The `'branch_matrix'` snapshot payload (see {@link CategoryTrendsPayload} on the `type`).
 * `countedBy: 'session'` marks a payload whose cells count sessions (#426); one stored
 * before that counted videos and isn't shown (`toBranchMatrix`).
 */
export type BranchMatrixPayload = {
  metric: 'branch_matrix';
  countedBy: 'session';
  matrixByYear: BranchMatrixByYear;
};

// --------------------------------------------------------------------------
// airtime_leaderboard — hosted live-minutes per talent (ids + totals only)
// --------------------------------------------------------------------------

/** Running per-talent hosted totals, keyed by talent id. */
export interface AirtimeAccumulator {
  totals: Map<string, { streamCount: number; liveMinutes: number }>;
}

export function createAirtimeAccumulator(): AirtimeAccumulator {
  return { totals: new Map() };
}

/**
 * Credit one stream's minutes to its **host** — the same attribution rule
 * `buildAirtimeLeaderboard` uses (crediting participants would count a collab's minutes
 * once per attendee; both owners of a shared channel get theirs, #532). Negative durations clamp to 0.
 */
export function accumulateAirtime(acc: AirtimeAccumulator, stream: DashboardStream): void {
  for (const talentId of videoOwnerIds(stream)) {
    let entry = acc.totals.get(talentId);
    if (!entry) {
      entry = { streamCount: 0, liveMinutes: 0 };
      acc.totals.set(talentId, entry);
    }
    entry.streamCount += 1;
    entry.liveMinutes += Math.max(0, stream.durationMin);
  }
}

/**
 * Publish the totals, ordered by hosted minutes then stream count then **talent id** —
 * an id tiebreak, not a name one, because the display order is re-derived per request
 * against the localized roster (`airtimeLeaderboardFromTotals`). Sorting here only makes
 * the stored payload deterministic so a re-run produces an identical row.
 */
export function finalizeAirtime(acc: AirtimeAccumulator): AirtimeTotals[] {
  return Array.from(acc.totals, ([talentId, totals]) => ({ talentId, ...totals })).sort(
    (a, b) =>
      b.liveMinutes - a.liveMinutes ||
      b.streamCount - a.streamCount ||
      a.talentId.localeCompare(b.talentId),
  );
}

/** The `'airtime_leaderboard'` snapshot payload (see {@link CategoryTrendsPayload} on the `type`). */
export type AirtimeLeaderboardPayload = {
  metric: 'airtime_leaderboard';
  /** Hosted totals per talent — ids only, never names or colors. */
  entries: AirtimeTotals[];
};
