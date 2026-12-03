/**
 * Cross-branch collaboration density — "is the EN × JP wall breaking down?".
 *
 * A symmetric branch × branch matrix derived from collab streams:
 *   - off-diagonal cell (X, Y) counts collab streams that involved at least one
 *     talent from branch X *and* at least one from branch Y (a bridge);
 *   - the diagonal cell (X, X) counts *intra-branch* collabs — streams with two
 *     or more talents from branch X.
 *
 * Pure and deterministic. Like `buildCollaborationGraph`, participant ids that
 * don't resolve to a known talent are ignored rather than throwing, so one dirty
 * row can't blank the matrix.
 */
import { BRANCHES, type BranchId, GENERATION_BRANCH, type Stream, type Talent } from '../types';

export interface BranchMatrixCell {
  source: BranchId;
  target: BranchId;
  /** Collab streams bridging the two branches (or intra-branch on the diagonal). */
  collabStreams: number;
}

export interface BranchCollabMatrix {
  /** Axis order (rows and columns), matching `BRANCHES`. */
  branches: readonly BranchId[];
  /** Full square matrix including the diagonal, row-major by `branches`. */
  cells: BranchMatrixCell[];
  /** Largest cell value — for normalizing colour intensity. */
  max: number;
}

/**
 * Build the branch × branch collaboration matrix. Only `collab` streams count.
 */
export function buildBranchCollabMatrix(
  talents: readonly Talent[],
  streams: readonly Stream[],
): BranchCollabMatrix {
  const branchOf = new Map<string, BranchId>();
  for (const talent of talents) branchOf.set(talent.id, GENERATION_BRANCH[talent.generation]);

  const indexOf = new Map<BranchId, number>(BRANCHES.map((branch, i) => [branch, i]));
  const counts: number[][] = BRANCHES.map(() => BRANCHES.map(() => 0));

  for (const stream of streams) {
    if (stream.kind !== 'collab') continue;

    // Distinct participants per branch on this stream.
    const perBranch = new Map<BranchId, number>();
    const seen = new Set<string>();
    for (const id of stream.participantIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const branch = branchOf.get(id);
      if (branch) perBranch.set(branch, (perBranch.get(branch) ?? 0) + 1);
    }

    const present = Array.from(perBranch.keys());

    // Off-diagonal: each unordered pair of distinct branches present (mirrored).
    for (let i = 0; i < present.length; i += 1) {
      for (let j = i + 1; j < present.length; j += 1) {
        const a = indexOf.get(present[i])!;
        const b = indexOf.get(present[j])!;
        counts[a][b] += 1;
        counts[b][a] += 1;
      }
    }

    // Diagonal: a branch contributing ≥2 talents is an intra-branch collab.
    for (const [branch, n] of perBranch) {
      if (n >= 2) {
        const a = indexOf.get(branch)!;
        counts[a][a] += 1;
      }
    }
  }

  const cells: BranchMatrixCell[] = [];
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

/** Japan has no daylight saving time, so a fixed offset is exact. */
const JAPAN_OFFSET_MS = 9 * 60 * 60 * 1000;

/** The matrix for every year filter the UI offers, prebuilt server-side. */
export interface BranchMatrixByYear {
  /** Ascending years observed across the streams, in Japan time (like the site's other years). */
  years: number[];
  /** The all-time matrix (no year filter). */
  all: BranchCollabMatrix;
  /** One matrix per observed year. */
  byYear: Record<number, BranchCollabMatrix>;
}

/**
 * A matrix with no observations — what the page renders while the nightly
 * `branch_matrix` snapshot is absent (#190). Zero-filled rather than absent so the
 * component can distinguish "nothing computed yet" (`max === 0`, no years) from a
 * genuine matrix and show its empty state instead of a grid of zeros.
 */
export function emptyBranchMatrixByYear(): BranchMatrixByYear {
  const cells: BranchMatrixCell[] = [];
  for (const source of BRANCHES) {
    for (const target of BRANCHES) cells.push({ source, target, collabStreams: 0 });
  }
  return { years: [], all: { branches: BRANCHES, cells, max: 0 }, byYear: {} };
}

/**
 * Build the matrix for "all time" plus every observed year, so the (client)
 * component's year filter can switch between small prebuilt matrices instead of
 * receiving every raw stream — at tens of thousands of streams the raw rows
 * dominate the page payload, while each matrix is a handful of cells.
 */
export function buildBranchMatrixByYear(
  talents: readonly Talent[],
  streams: readonly Stream[],
): BranchMatrixByYear {
  const perYear = new Map<number, Stream[]>();
  for (const stream of streams) {
    // The year in Japan, as the collab view's share of collabs counts it (#418).
    const year = new Date(Date.parse(stream.startedAt) + JAPAN_OFFSET_MS).getUTCFullYear();
    if (Number.isNaN(year)) continue;
    const bucket = perYear.get(year);
    if (bucket) bucket.push(stream);
    else perYear.set(year, [stream]);
  }

  const years = Array.from(perYear.keys()).sort((a, b) => a - b);
  const byYear: Record<number, BranchCollabMatrix> = {};
  for (const year of years) {
    byYear[year] = buildBranchCollabMatrix(talents, perYear.get(year) ?? []);
  }

  return { years, all: buildBranchCollabMatrix(talents, streams), byYear };
}
