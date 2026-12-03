'use client';

import { useEffect, useRef, useState } from 'react';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import type { MomentKind, TalentMomentsLabels } from '@/domain/talent/moments';
import { MOMENT_KINDS } from '@/domain/talent/moments';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/** One row, already formatted on the server (dates included), so nothing here depends on the clock. */
export interface MomentRow {
  key: string;
  kind: MomentKind;
  /** The date line before the kind, e.g. 「2026年10月14日・」 (— when the date is unknown). */
  dateLead: string;
  kindText: string;
  title: string;
  videoId: string | null;
  value: string;
  note: string;
}

export type MomentFilter = 'all' | MomentKind;

/** How many rows show before 「すべて見る」. */
export const MOMENTS_INITIAL = 6;

const FILTERS: readonly MomentFilter[] = ['all', ...MOMENT_KINDS];

function RowBody({ row }: { row: MomentRow }) {
  return (
    <>
      {row.videoId ? (
        <VideoArt videoId={row.videoId} shape="wide" />
      ) : (
        <span aria-hidden="true" className="block aspect-video rounded-lg bg-white/[0.06]" />
      )}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-xs text-muted sm:text-[13px]">
          {row.dateLead}
          <span className="text-accent">{row.kindText}</span>
        </span>
        <span className="text-sm font-medium leading-normal break-words sm:text-base">
          {row.title}
        </span>
        {/* Phones: the number sits under the title. */}
        <span className="text-[13px] tabular-nums sm:hidden">
          {row.value}
          {row.note ? <span className="text-muted"> {row.note}</span> : null}
        </span>
      </span>
      {/* From `sm`: the number gets its own column on the right. */}
      <span className="hidden text-right tabular-nums sm:block">
        <span className="block text-[22px] font-light leading-tight">{row.value}</span>
        {row.note ? <span className="block text-xs text-muted">{row.note}</span> : null}
      </span>
    </>
  );
}

const rowClass =
  'grid grid-cols-[112px_minmax(0,1fr)] items-start gap-3 py-3.5 sm:grid-cols-[168px_minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:py-4';

export interface MomentsListProps {
  rows: MomentRow[];
  labels: TalentMomentsLabels;
  /** Start on another filter — for stories and tests. */
  initialFilter?: MomentFilter;
}

/**
 * The filter chips and the rows of 盛り上がった動画. Real `<button aria-pressed>` chips; the
 * first {@link MOMENTS_INITIAL} rows show, and 「すべて見る」 opens the rest in place and moves
 * focus to the first new row.
 */
export function MomentsList({ rows, labels, initialFilter = 'all' }: MomentsListProps) {
  const [filter, setFilter] = useState<MomentFilter>(initialFilter);
  const [expanded, setExpanded] = useState(false);
  const [focusFirstNew, setFocusFirstNew] = useState(false);
  const firstNewRef = useRef<HTMLElement | null>(null);
  const keepFirstNew = (el: HTMLElement | null) => {
    firstNewRef.current = el;
  };

  useEffect(() => {
    if (!focusFirstNew) return;
    firstNewRef.current?.focus();
    setFocusFirstNew(false);
  }, [focusFirstNew]);

  const visible = filter === 'all' ? rows : rows.filter((row) => row.kind === filter);
  const shown = expanded ? visible : visible.slice(0, MOMENTS_INITIAL);
  const hiddenCount = visible.length - shown.length;

  return (
    <>
      <div
        role="group"
        aria-label={labels.filterAria}
        className="mt-4 flex flex-wrap gap-1.5 sm:mt-5 sm:gap-2"
      >
        {FILTERS.map((f) => {
          const pressed = f === filter;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={pressed}
              data-testid={`moments-filter-${f}`}
              onClick={() => {
                setFilter(f);
                // Each filter starts on its first rows again.
                setExpanded(false);
              }}
              className={cn(
                'h-11 rounded px-3.5 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none sm:px-4 sm:text-sm',
                pressed ? 'bg-white text-page' : 'bg-white/10 text-white hover:bg-white/15',
              )}
            >
              {labels.filters[f]}
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p role="status" className="mt-4 text-sm text-muted" data-testid="moments-filter-empty">
          {fillTemplate(labels.emptyFilter, { kind: labels.filters[filter] })}
        </p>
      ) : (
        <ol className="mt-3 sm:mt-4" data-testid="moments-list">
          {shown.map((row, index) => {
            const isFirstNew = expanded && index === MOMENTS_INITIAL;
            return (
              <li
                key={row.key}
                className="border-t border-white/14"
                data-testid={`moment-${row.key}`}
              >
                {row.videoId ? (
                  <a
                    ref={isFirstNew ? keepFirstNew : undefined}
                    href={`https://www.youtube.com/watch?v=${row.videoId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      rowClass,
                      'rounded-sm transition-colors hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none',
                    )}
                  >
                    <RowBody row={row} />
                  </a>
                ) : (
                  <div
                    ref={isFirstNew ? keepFirstNew : undefined}
                    tabIndex={isFirstNew ? -1 : undefined}
                    className={rowClass}
                  >
                    <RowBody row={row} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {hiddenCount > 0 ? (
        <button
          type="button"
          data-testid="moments-show-all"
          onClick={() => {
            setExpanded(true);
            setFocusFirstNew(true);
          }}
          className="mt-1 min-h-11 text-sm underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {fillTemplate(labels.showAll, { count: visible.length })}
        </button>
      ) : null}
    </>
  );
}
