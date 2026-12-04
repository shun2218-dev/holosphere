/**
 * Cross-branch collaboration density — "is the EN × JP wall breaking down?".
 *
 * A symmetric branch × branch matrix derived from collab streams:
 *   - off-diagonal cell (X, Y) counts collabs that involved at least one talent from
 *     branch X *and* at least one from branch Y (a bridge);
 *   - the diagonal cell (X, X) counts *intra-branch* collabs — two or more talents
 *     from branch X.
 *
 * **Counted as sessions (#426).** A cell takes the collab videos that qualify for it,
 * groups them with `groupSessions` (one event streamed from several channels is one;
 * Shorts are left out) and counts the groups: the same rule as every other collab
 * count on the site. A session's year is its first video's, in Japan.
 *
 * Pure and deterministic. Like `buildCollaborationGraph`, participant ids that
 * don't resolve to a known talent are ignored rather than throwing, so one dirty
 * row can't blank the matrix. The nightly fold (`src/scripts/_dashboard.ts`) calls
 * {@link branchMatrixFromCollabs} too, so the two can't drift apart.
 */

import { groupSessions, type SessionVideo } from '../collab/collab-sessions';
import { japanYear } from '../japan-year';
import {
  BRANCHES,
  type BranchId,
  GENERATION_BRANCH,
  type GenerationId,
  type Stream,
  type StreamKind,
} from '../types';

export interface BranchMatrixCell {
  source: BranchId;
  target: BranchId;
  /** Collab sessions bridging the two branches (or intra-branch on the diagonal). */
  sessions: number;
}

export interface BranchCollabMatrix {
  /** Axis order (rows and columns), matching `BRANCHES`. */
  branches: readonly BranchId[];
  /** Full square matrix including the diagonal, row-major by `branches`. */
  cells: BranchMatrixCell[];
  /** Largest cell value — for normalizing colour intensity. */
  max: number;
}

/** The matrix for every year filter the UI offers, prebuilt server-side. */
export interface BranchMatrixByYear {
  /** Ascending years observed across the streams, in Japan time (like the site's other years). */
  years: number[];
  /** The all-time matrix (no year filter). */
  all: BranchCollabMatrix;
  /** One matrix per observed year. */
  byYear: Record<number, BranchCollabMatrix>;
}

/** One video as the matrix reads it: what grouping needs, and its kind. */
export interface BranchMatrixVideo extends SessionVideo {
  kind: StreamKind;
}

/** Each talent's branch, from the roster. */
export function branchOfRoster(
  roster: readonly { id: string; generation: GenerationId }[],
): Map<string, BranchId> {
  return new Map(roster.map((member) => [member.id, GENERATION_BRANCH[member.generation]]));
}

const zeroMatrix = (): number[][] => BRANCHES.map(() => BRANCHES.map(() => 0));

/**
 * The cells (row ≤ column, by `BRANCHES` index) a video counts in: every unordered pair
 * of distinct branches among its participants, and the diagonal of a branch with two or
 * more of them. Participants are deduplicated; unknown ids are ignored.
 */
function cellsOf(video: BranchMatrixVideo, branchOf: ReadonlyMap<string, BranchId>): string[] {
  const perBranch = new Map<number, number>();
  for (const id of new Set(video.participantIds)) {
    const branch = branchOf.get(id);
    if (branch === undefined) continue;
    const index = BRANCHES.indexOf(branch);
    perBranch.set(index, (perBranch.get(index) ?? 0) + 1);
  }
  const present = [...perBranch.keys()].sort((a, b) => a - b);
  const cells: string[] = [];
  for (let i = 0; i < present.length; i += 1) {
    for (let j = i + 1; j < present.length; j += 1) cells.push(`${present[i]}:${present[j]}`);
  }
  for (const [index, count] of perBranch) if (count >= 2) cells.push(`${index}:${index}`);
  return cells;
}

/** Shape a raw count matrix into the published `BranchCollabMatrix` (cells + max). */
function toMatrix(counts: number[][]): BranchCollabMatrix {
  const cells: BranchMatrixCell[] = [];
  let max = 0;
  for (let i = 0; i < BRANCHES.length; i += 1) {
    for (let j = 0; j < BRANCHES.length; j += 1) {
      const sessions = counts[i][j];
      cells.push({ source: BRANCHES[i], target: BRANCHES[j], sessions });
      if (sessions > max) max = sessions;
    }
  }
  return { branches: BRANCHES, cells, max };
}

/**
 * The matrices from the collab videos and the years observed: the one implementation
 * behind {@link buildBranchMatrixByYear} and the nightly fold.
 *
 * `years` are every year any stream started in (a year of solo streams only still gets
 * its honest all-zero matrix, so the year filter's chips don't depend on collabs). A
 * session counts all-time, and in its first video's year when that is readable; a
 * session of one undated video counts all-time only.
 */
export function branchMatrixFromCollabs(
  branchOf: ReadonlyMap<string, BranchId>,
  videos: readonly BranchMatrixVideo[],
  years: Iterable<number>,
): BranchMatrixByYear {
  const perCell = new Map<string, BranchMatrixVideo[]>();
  for (const video of videos) {
    if (video.kind !== 'collab') continue;
    for (const key of cellsOf(video, branchOf)) {
      const list = perCell.get(key);
      if (list) list.push(video);
      else perCell.set(key, [video]);
    }
  }

  const sortedYears = [...new Set(years)].sort((a, b) => a - b);
  const all = zeroMatrix();
  const byYearCounts = new Map(sortedYears.map((year) => [year, zeroMatrix()]));
  const add = (counts: number[][], i: number, j: number): void => {
    counts[i][j] += 1;
    if (i !== j) counts[j][i] += 1;
  };

  for (const [key, list] of perCell) {
    const [i, j] = key.split(':').map(Number);
    for (const session of groupSessions(list)) {
      add(all, i, j);
      const year = japanYear(Date.parse(session[0].startedAt));
      const counts = byYearCounts.get(year);
      if (counts) add(counts, i, j);
    }
  }

  const byYear: Record<number, BranchCollabMatrix> = {};
  for (const [year, counts] of byYearCounts) byYear[year] = toMatrix(counts);
  return { years: sortedYears, all: toMatrix(all), byYear };
}

/** The years (in Japan) the streams started in; unreadable dates are skipped. */
function observedYears(streams: readonly { startedAt: string }[]): number[] {
  const years = new Set<number>();
  for (const stream of streams) {
    const year = japanYear(Date.parse(stream.startedAt));
    if (!Number.isNaN(year)) years.add(year);
  }
  return [...years];
}

/**
 * Build the branch × branch collaboration matrix over every stream (all time). Only
 * `collab` streams count.
 */
export function buildBranchCollabMatrix(
  talents: readonly { id: string; generation: GenerationId }[],
  streams: readonly Stream[],
): BranchCollabMatrix {
  return branchMatrixFromCollabs(branchOfRoster(talents), streams, []).all;
}

/**
 * A matrix with no observations — what the page renders while the nightly
 * `branch_matrix` snapshot is absent (#190). Zero-filled rather than absent so the
 * component can distinguish "nothing computed yet" (`max === 0`, no years) from a
 * genuine matrix and show its empty state instead of a grid of zeros.
 */
export function emptyBranchMatrixByYear(): BranchMatrixByYear {
  return { years: [], all: toMatrix(zeroMatrix()), byYear: {} };
}

/**
 * Build the matrix for "all time" plus every observed year, so the (client)
 * component's year filter can switch between small prebuilt matrices instead of
 * receiving every raw stream — at tens of thousands of streams the raw rows
 * dominate the page payload, while each matrix is a handful of cells.
 */
export function buildBranchMatrixByYear(
  talents: readonly { id: string; generation: GenerationId }[],
  streams: readonly Stream[],
): BranchMatrixByYear {
  return branchMatrixFromCollabs(branchOfRoster(talents), streams, observedYears(streams));
}
