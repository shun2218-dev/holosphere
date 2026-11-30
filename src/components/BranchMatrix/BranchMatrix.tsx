'use client';

import { useMemo, useState } from 'react';

import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import type { BranchMatrixByYear } from '@/domain/branch/branch-matrix';
import { BRANCH_LABELS, type BranchId } from '@/domain/types';

export interface BranchMatrixProps {
  /**
   * Prebuilt all-time + per-year matrices (`buildBranchMatrixByYear`), computed
   * on the server — the raw stream rows must never cross into the client
   * payload (at ~70k streams they once bloated the page by tens of MB); each
   * matrix is a handful of cells.
   */
  matrixByYear: BranchMatrixByYear;
  className?: string;
}

const CELL = 64;
const LEFT = 64;
const TOP = 24;
const FILL = '#8fe3ff'; // the site accent
/** At this fill opacity and above, black labels are easier to read than white ones. */
const DARK_LABEL_OPACITY = 0.47;

/**
 * The stored matrix names its own axes. One from before DEV_IS joined JP still has
 * a DEV_IS row until the next nightly run, and its counts can't be added up
 * afterwards, so show it as it was counted.
 */
const labelOf = (branch: BranchId): string => BRANCH_LABELS[branch] ?? branch;

const chipClass = (active: boolean): string =>
  `rounded-control px-3 py-1 text-sm transition ${
    active ? 'bg-white text-black' : 'bg-white/10 text-muted hover:bg-white/20'
  }`;

/**
 * Cross-branch collaboration matrix — answers "is the EN × JP wall breaking
 * down?". The all-time and per-year matrices arrive prebuilt (see
 * `BranchMatrixProps.matrixByYear`); this component owns the year filter and
 * the SVG rendering. Off-diagonal (bridge) cells use the accent colour scale;
 * diagonal (intra-branch) cells are shown muted, since intra-branch collabs
 * dominate and would otherwise wash out the cross-branch signal. Counts are
 * printed in-cell, so the matrix is legible without hover.
 */
export function BranchMatrix({ matrixByYear, className }: BranchMatrixProps) {
  const { years } = matrixByYear;

  const [year, setYear] = useState<number | 'all'>('all');

  const matrix =
    year === 'all' ? matrixByYear.all : (matrixByYear.byYear[year] ?? matrixByYear.all);

  // Colour scale uses the off-diagonal max so the cross-branch cells stay legible.
  const offMax = useMemo(() => {
    let m = 0;
    for (const c of matrix.cells) {
      if (c.source !== c.target && c.collabStreams > m) m = c.collabStreams;
    }
    return m;
  }, [matrix]);

  const n = matrix.branches.length;
  const VIEW_W = LEFT + n * CELL;
  const VIEW_H = TOP + n * CELL;
  const label = year === 'all' ? 'all time' : `${year}`;

  // No collab anywhere in the matrix: either the roster genuinely has none, or the
  // nightly rollup that feeds this board has not run yet (#190). A grid of zeros would
  // read as "measured zero", so say "nothing to show yet" instead.
  if (matrixByYear.all.max === 0 && years.length === 0) {
    return (
      <figure className={className} data-testid="branch-matrix">
        <p className="py-8 text-center text-sm text-muted" data-testid="matrix-empty">
          No collaborations to chart yet.
        </p>
      </figure>
    );
  }

  return (
    <figure className={className} data-testid="branch-matrix">
      <div
        className="mb-4 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Filter by year"
      >
        <button
          type="button"
          onClick={() => setYear('all')}
          aria-pressed={year === 'all'}
          data-testid="matrix-year-all"
          className={chipClass(year === 'all')}
        >
          All time
        </button>
        {years.map((y) => (
          <button
            key={y}
            type="button"
            onClick={() => setYear(y)}
            aria-pressed={year === y}
            data-testid={`matrix-year-${y}`}
            className={chipClass(year === y)}
          >
            {y}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <svg
          role="img"
          aria-label={`Cross-branch collaboration matrix (${label}). Rows and columns are hololive branches; each cell counts collab streams bridging the two branches, with the diagonal counting intra-branch collabs.`}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="w-full"
          style={{ minWidth: 360, maxWidth: 520 }}
        >
          {matrix.branches.map((branch, j) => (
            <text
              key={`col-${branch}`}
              x={LEFT + j * CELL + CELL / 2}
              y={TOP - 8}
              textAnchor="middle"
              fontSize={11}
              fill="rgba(255,255,255,0.6)"
            >
              {labelOf(branch)}
            </text>
          ))}
          {matrix.branches.map((branch, i) => (
            <text
              key={`row-${branch}`}
              x={LEFT - 10}
              y={TOP + i * CELL + CELL / 2 + 4}
              textAnchor="end"
              fontSize={11}
              fill="rgba(255,255,255,0.6)"
            >
              {labelOf(branch)}
            </text>
          ))}
          {matrix.branches.map((rowBranch, i) =>
            matrix.branches.map((colBranch, j) => {
              const cell = matrix.cells[i * n + j];
              const isDiagonal = i === j;
              const opacity = isDiagonal
                ? 0
                : cell.collabStreams === 0
                  ? 0.06
                  : 0.18 + 0.82 * (offMax === 0 ? 0 : cell.collabStreams / offMax);
              const x = LEFT + j * CELL;
              const y = TOP + i * CELL;
              return (
                <g key={`${rowBranch}-${colBranch}`}>
                  <rect
                    x={x + 2}
                    y={y + 2}
                    width={CELL - 4}
                    height={CELL - 4}
                    rx={6}
                    fill={isDiagonal ? 'rgba(255,255,255,0.05)' : FILL}
                    fillOpacity={isDiagonal ? 1 : opacity}
                    stroke={isDiagonal ? 'rgba(255,255,255,0.12)' : 'transparent'}
                    strokeDasharray={isDiagonal ? '3 3' : undefined}
                  />
                  <text
                    x={x + CELL / 2}
                    y={y + CELL / 2 + 4}
                    textAnchor="middle"
                    fontSize={13}
                    data-testid={`matrix-label-${rowBranch}-${colBranch}`}
                    fill={opacity >= DARK_LABEL_OPACITY ? '#000000' : '#ffffff'}
                  >
                    {cell.collabStreams}
                  </text>
                </g>
              );
            }),
          )}
        </svg>
      </div>

      <VisuallyHidden>
        <table>
          <caption>Collab streams between hololive branches ({label})</caption>
          <thead>
            <tr>
              <th scope="col">Branch</th>
              {matrix.branches.map((b) => (
                <th key={b} scope="col">
                  {labelOf(b)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.branches.map((rowBranch, i) => (
              <tr key={rowBranch}>
                <th scope="row">{labelOf(rowBranch)}</th>
                {matrix.branches.map((colBranch, j) => (
                  <td key={colBranch}>{matrix.cells[i * n + j].collabStreams}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </VisuallyHidden>
    </figure>
  );
}
