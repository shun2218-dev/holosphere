/**
 * Dashboard rollup accumulators (issue #190) — the nightly precompute behind the three
 * boards that used to derive themselves from the **whole `streams` table on every
 * request**: the category trends (`/tags`), the cross-branch collaboration matrix and the
 * airtime leaderboard (`/talents?view=activity`).
 *
 * Like `_associations.ts`, these are **pure and framework-free** — no DB, no I/O — and are
 * shaped as `create* → accumulate* → finalize*` folds so the nightly job
 * (`refresh-analytics.ts`) can feed them from its single keyset scan and keep memory flat
 * regardless of table size. The running state is tiny: a bucket table per granularity, a
 * 3×3 integer matrix per observed year, and two integers per talent.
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

import type { BranchCollabMatrix, BranchMatrixByYear } from '@/domain/branch/branch-matrix';
import { bucketKey, bucketStart, type Granularity } from '@/domain/buckets';
import { japanYear } from '@/domain/japan-year';
import {
  type CategoryTrendBucket,
  type CategoryTrends,
  primaryCategory,
} from '@/domain/tag/category-trends';
import { STREAM_CATEGORIES, type StreamCategory } from '@/domain/tag/tags';
import type { AirtimeTotals } from '@/domain/talent/leaderboard';
import {
  BRANCHES,
  type BranchId,
  GENERATION_BRANCH,
  type GenerationId,
  type StreamKind,
} from '@/domain/types';

/**
 * One scanned stream, reduced to the columns these rollups consume. Deliberately
 * *not* the domain `Stream`: the nightly scan never materializes titles or
 * descriptions for the whole table.
 */
export interface DashboardStream {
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
 * Running counts: one 3×3 matrix for all time plus one per observed year. Cell values
 * only — no talent ever appears in the payload, which is what keeps this board a
 * *branch* view rather than a per-talent ranking.
 */
export interface BranchMatrixAccumulator {
  branchOf: Map<string, BranchId>;
  all: number[][];
  byYear: Map<number, number[][]>;
}

const zeroMatrix = (): number[][] => BRANCHES.map(() => BRANCHES.map(() => 0));

export function createBranchMatrixAccumulator(
  roster: readonly RosterMember[],
): BranchMatrixAccumulator {
  const branchOf = new Map<string, BranchId>();
  for (const member of roster) branchOf.set(member.id, GENERATION_BRANCH[member.generation]);
  return { branchOf, all: zeroMatrix(), byYear: new Map() };
}

/**
 * Count one stream into a matrix, mirroring `buildBranchCollabMatrix` exactly: only
 * `collab` streams count; participants are deduplicated and resolved to a branch
 * (unknown ids are ignored, never thrown on); every unordered pair of distinct branches
 * present increments both mirrored off-diagonal cells; a branch contributing two or more
 * talents increments its diagonal.
 */
function countInto(
  counts: number[][],
  stream: DashboardStream,
  branchOf: Map<string, BranchId>,
): void {
  const perBranch = new Map<BranchId, number>();
  const seen = new Set<string>();
  for (const id of stream.participantIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const branch = branchOf.get(id);
    if (branch) perBranch.set(branch, (perBranch.get(branch) ?? 0) + 1);
  }

  const present = Array.from(perBranch.keys());
  for (let i = 0; i < present.length; i += 1) {
    for (let j = i + 1; j < present.length; j += 1) {
      const a = BRANCHES.indexOf(present[i]);
      const b = BRANCHES.indexOf(present[j]);
      counts[a][b] += 1;
      counts[b][a] += 1;
    }
  }
  for (const [branch, n] of perBranch) {
    if (n >= 2) {
      const a = BRANCHES.indexOf(branch);
      counts[a][a] += 1;
    }
  }
}

/**
 * Fold one stream into the all-time matrix and into its year's.
 *
 * Two details are load-bearing for equivalence with `buildBranchMatrixByYear`:
 * **every** dated stream opens its year bucket (the year filter's chips come from the
 * observed years, not from the years that happen to contain a collab, so a year of
 * solo-only streams still appears — as an honest all-zero matrix); and an undated
 * stream is dropped from the per-year matrices while still counting all-time.
 */
export function accumulateBranchMatrix(
  acc: BranchMatrixAccumulator,
  stream: DashboardStream,
): void {
  // The year in Japan, exactly as `buildBranchMatrixByYear` and the share of collabs (#418).
  const year = japanYear(stream.startedAt.getTime());
  let counts: number[][] | undefined;
  if (!Number.isNaN(year)) {
    counts = acc.byYear.get(year);
    if (!counts) {
      counts = zeroMatrix();
      acc.byYear.set(year, counts);
    }
  }

  if (stream.kind !== 'collab') return;
  countInto(acc.all, stream, acc.branchOf);
  if (counts) countInto(counts, stream, acc.branchOf);
}

/** Shape a raw count matrix into the published `BranchCollabMatrix` (cells + max). */
function toMatrix(counts: number[][]): BranchCollabMatrix {
  const cells = [];
  let max = 0;
  for (let i = 0; i < BRANCHES.length; i += 1) {
    for (let j = 0; j < BRANCHES.length; j += 1) {
      const collabStreams = counts[i][j];
      cells.push({ source: BRANCHES[i], target: BRANCHES[j], collabStreams });
      if (collabStreams > max) max = collabStreams;
    }
  }
  return { branches: BRANCHES, cells, max };
}

export function finalizeBranchMatrix(acc: BranchMatrixAccumulator): BranchMatrixByYear {
  const years = Array.from(acc.byYear.keys()).sort((a, b) => a - b);
  const byYear: Record<number, BranchCollabMatrix> = {};
  for (const year of years) byYear[year] = toMatrix(acc.byYear.get(year) ?? zeroMatrix());
  return { years, all: toMatrix(acc.all), byYear };
}

/** The `'branch_matrix'` snapshot payload (see {@link CategoryTrendsPayload} on the `type`). */
export type BranchMatrixPayload = {
  metric: 'branch_matrix';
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
 * once per attendee). Negative durations clamp to 0.
 */
export function accumulateAirtime(acc: AirtimeAccumulator, stream: DashboardStream): void {
  let entry = acc.totals.get(stream.hostId);
  if (!entry) {
    entry = { streamCount: 0, liveMinutes: 0 };
    acc.totals.set(stream.hostId, entry);
  }
  entry.streamCount += 1;
  entry.liveMinutes += Math.max(0, stream.durationMin);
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
