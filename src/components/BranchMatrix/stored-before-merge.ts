import type { BranchCollabMatrix, BranchMatrixByYear } from '@/domain/branch/branch-matrix';
import type { BranchId } from '@/domain/types';

/** The axes of a matrix stored before DEV_IS joined JP, in their old order. */
export const OLD_BRANCHES = ['JP', 'DEV_IS', 'EN', 'ID'] as const;

/** Row by row. Real matrices are symmetrical, but here a misplaced value must show. */
export const OLD_COUNTS = [
  [11, 12, 13, 14],
  [21, 22, 23, 24],
  [31, 32, 33, 34],
  [41, 42, 43, 44],
];

// Stored as JSON, so its branches can be ones that `BranchId` no longer has.
const branches = OLD_BRANCHES as readonly string[] as readonly BranchId[];

const all: BranchCollabMatrix = {
  branches,
  cells: branches.flatMap((source, row) =>
    branches.map((target, column) => ({ source, target, collabStreams: OLD_COUNTS[row][column] })),
  ),
  max: 44,
};

/** For the tests and the story: a stored 4×4 matrix that still has DEV_IS. */
export const STORED_BEFORE_MERGE: BranchMatrixByYear = {
  years: [2024],
  all,
  byYear: { 2024: all },
};
