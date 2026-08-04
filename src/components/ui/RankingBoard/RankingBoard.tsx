import type { ReactNode } from 'react';

export interface RankingBoardProps {
  /**
   * Board test id, e.g. `now-rising`. Also prefixes the empty/footnote/as-of
   * ids (`now-rising-empty`, …), so each board keeps the ids it had before.
   */
  testId: string;
  /** Encouraging copy shown instead of the list when there is nothing yet. */
  emptyText: string;
  /** Accessible name for the ordered list. */
  listAria: string;
  /** The rows — `<li>` elements, typically `VideoRow`s. Empty renders {@link RankingBoardProps.emptyText}. */
  children: ReactNode;
  /** `true` when there are no rows. Explicit rather than inspecting `children`. */
  empty: boolean;
  /** How the ordering was derived — always shown, never hover-gated. */
  footnote?: string;
  /** Provenance line ("Data as of …"); `null` when the board has no compute time. */
  dataAsOf?: string | null;
  /** Off-screen `<defs>` (gradients) referenced by the rows. */
  defs?: ReactNode;
  className?: string;
}

/**
 * The scaffold every metric-ordered board shares: empty state, the ordered
 * list, and the footnote + provenance line beneath it.
 *
 * Three boards maintained their own copy of this shell, which is how they
 * drifted — the same "data as of" line, the same empty-state classes, written
 * three times. Keeping the footnote and provenance in the scaffold also makes
 * them hard to *omit*, which matters: an ordered list of talents without its
 * framing is exactly what the no-shaming rule forbids
 * (`docs/OOUI_MODEL.md` §6.1).
 */
export function RankingBoard({
  testId,
  emptyText,
  listAria,
  children,
  empty,
  footnote,
  dataAsOf,
  defs,
  className,
}: RankingBoardProps) {
  if (empty) {
    return (
      <div className={className} data-testid={testId}>
        <p className="py-8 text-center text-sm text-white/50" data-testid={`${testId}-empty`}>
          {emptyText}
        </p>
      </div>
    );
  }

  return (
    <div className={className} data-testid={testId}>
      {defs}

      <ol className="flex flex-col divide-y divide-white/5" aria-label={listAria}>
        {children}
      </ol>

      <div className="mt-4 flex flex-col gap-1 text-xs text-white/40">
        {footnote && <p data-testid={`${testId}-footnote`}>{footnote}</p>}
        {dataAsOf && <p data-testid={`${testId}-as-of`}>{dataAsOf}</p>}
      </div>
    </div>
  );
}
