'use client';

import { useState } from 'react';

import type { BranchCollabMatrix, BranchMatrixByYear } from '@/domain/branch/branch-matrix';
import { BRANCH_LABELS, type BranchId } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import { sentenceGap } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillAround, fillTemplate } from '@/utils/template';

export type BranchMatrixLabels = Dictionary['collabView']['crossBranch'];

export interface BranchMatrixProps {
  /**
   * Prebuilt all-time + per-year matrices (`buildBranchMatrixByYear`), computed
   * on the server — the raw stream rows must never cross into the client
   * payload (at ~70k streams they once bloated the page by tens of MB); each
   * matrix is a handful of cells.
   */
  matrixByYear: BranchMatrixByYear;
  labels: BranchMatrixLabels;
  locale: Locale;
  /**
   * When the nightly snapshot was counted (`computedAt`), or null when unknown. The
   * counts are not live, so the table says how old they are (UI_SPEC principle 3).
   */
  computedAt?: string | null;
  /**
   * The stored matrix was counted the old way and is hidden until the nightly job
   * counts it again (#426): the empty state says so, instead of "no collabs yet".
   */
  waitingForRecount?: boolean;
  className?: string;
}

/**
 * The stored matrix names its own axes. One from before DEV_IS joined JP still has
 * a DEV_IS row until the next nightly run, and its counts can't be added up
 * afterwards, so show it as it was counted.
 */
const labelOf = (branch: BranchId): string => BRANCH_LABELS[branch] ?? branch;

/** At least 44px each way, so a four-character year is as easy to tap as the rest. */
const TAB =
  'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

/** Every pair of different branches, in axis order: JP–EN, JP–ID, EN–ID. */
function bridges(matrix: BranchCollabMatrix) {
  const n = matrix.branches.length;
  const pairs: { first: BranchId; second: BranchId; count: number }[] = [];
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      pairs.push({
        first: matrix.branches[i],
        second: matrix.branches[j],
        count: matrix.cells[i * n + j].sessions,
      });
    }
  }
  return pairs;
}

/**
 * 「ブランチを越えたコラボ」 (#418): how many streams had people from two branches
 * on them, as a sentence and a plain 3×3 table of numbers. The diagonal — collabs
 * inside one branch — is dimmed, because it dwarfs the rest. A year switch picks
 * all time or one year; every matrix arrives prebuilt (see `matrixByYear`).
 */
export function BranchMatrix({
  matrixByYear,
  labels,
  locale,
  computedAt = null,
  waitingForRecount = false,
  className,
}: BranchMatrixProps) {
  const { years } = matrixByYear;
  const [year, setYear] = useState<number | 'all'>('all');
  const number = new Intl.NumberFormat(locale);
  const counted = computedAt ? new Date(computedAt) : null;
  const asOf =
    counted && !Number.isNaN(counted.getTime())
      ? new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'Asia/Tokyo',
        }).format(counted)
      : null;

  // No collab anywhere in the matrix: either the roster genuinely has none, or the
  // nightly rollup that feeds this board has not run yet (#190). A grid of zeros would
  // read as "measured zero", so say "nothing to show yet" instead.
  if (matrixByYear.all.max === 0 && years.length === 0) {
    return (
      <div className={className} data-testid="branch-matrix">
        <p className="text-muted" data-testid="matrix-empty">
          {waitingForRecount ? labels.waiting : labels.empty}
        </p>
      </div>
    );
  }

  const matrix =
    year === 'all' ? matrixByYear.all : (matrixByYear.byYear[year] ?? matrixByYear.all);
  const n = matrix.branches.length;
  const [lead, ...rest] = bridges(matrix);
  const period = year === 'all' ? labels.allTime : fillTemplate(labels.year, { year });
  const [before, after] = lead
    ? fillAround(lead.count === 1 ? labels.headlineOne : labels.headline, 'count', {
        first: labelOf(lead.first),
        second: labelOf(lead.second),
      })
    : ['', ''];
  const restText =
    rest.length > 0
      ? rest
          .map((pair) =>
            fillTemplate(labels.rest, {
              first: labelOf(pair.first),
              second: labelOf(pair.second),
              count: number.format(pair.count),
            }),
          )
          .join(labels.restSeparator) + labels.restEnd
      : '';

  return (
    <div className={className} data-testid="branch-matrix">
      {lead ? (
        <p className="text-base md:text-xl" data-testid="matrix-headline">
          {before}
          <span className="font-light text-[30px] tabular-nums tracking-[-0.02em] md:text-[44px]">
            {number.format(lead.count)}
          </span>
          {after}
          {/* The other pairs are in the table right below; a phone skips them here. */}
          <span className="hidden md:inline">
            {restText ? sentenceGap(locale) + restText : null}
          </span>
        </p>
      ) : null}

      <div
        role="group"
        aria-label={labels.yearsAria}
        className="-mr-5 mt-1.5 flex gap-x-4 overflow-x-auto whitespace-nowrap pr-5 text-[13px] tabular-nums md:mt-4 md:mr-0 md:flex-wrap md:gap-x-[22px] md:pr-0 md:text-sm"
      >
        {(['all', ...years.toReversed()] as const).map((option) => {
          const active = option === year;
          return (
            <button
              key={option}
              type="button"
              onClick={() => setYear(option)}
              aria-pressed={active}
              data-testid={`matrix-year-${option}`}
              className={cn(TAB, active && 'text-accent underline decoration-1 underline-offset-8')}
            >
              {option === 'all' ? labels.allTime : option}
            </button>
          );
        })}
      </div>

      <table className="mt-2 w-full table-fixed border-collapse md:mt-4 md:w-[680px]">
        <caption className="sr-only">{fillTemplate(labels.caption, { period })}</caption>
        <colgroup>
          <col className="w-11 md:w-20" />
          {matrix.branches.map((branch) => (
            <col key={branch} />
          ))}
        </colgroup>
        <thead>
          <tr className="text-left text-muted text-xs md:text-[13px]">
            <th scope="col" className="pb-2 font-normal">
              <span className="sr-only">{labels.corner}</span>
            </th>
            {matrix.branches.map((branch) => (
              <th key={branch} scope="col" className="pb-2 font-normal">
                {labelOf(branch)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.branches.map((rowBranch, i) => (
            <tr key={rowBranch} className="border-line border-t">
              <th scope="row" className="text-left font-normal text-muted text-xs md:text-[13px]">
                {labelOf(rowBranch)}
              </th>
              {matrix.branches.map((columnBranch, j) => (
                <td
                  key={columnBranch}
                  data-testid={`matrix-label-${rowBranch}-${columnBranch}`}
                  data-diagonal={i === j ? 'true' : undefined}
                  className={cn(
                    // Below 360px a five-digit count needs smaller type and a gap
                    // on its right, or it touches the next column's.
                    'py-2.5 pr-2 font-light text-[18px] tabular-nums min-[360px]:text-[22px] md:py-3.5 md:pr-0 md:text-[32px]',
                    i === j && 'text-muted opacity-70',
                  )}
                >
                  {number.format(matrix.cells[i * n + j].sessions)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-muted text-xs md:text-[13px]">
        {labels.note}
        {asOf ? sentenceGap(locale) : null}
        {asOf ? (
          <span data-testid="matrix-computed-at">
            {fillTemplate(labels.computedAt, { date: asOf })}
          </span>
        ) : null}
      </p>
    </div>
  );
}
