'use client';

import { useEffect, useRef, useState } from 'react';

import { ErrorBand } from '@/components/ui/ErrorBand';
import { Icon } from '@/components/ui/Icon';
import { StatusMessage } from '@/components/ui/StatusMessage';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import type { MomentKind, TalentMomentsLabels } from '@/domain/talent/moments';
import { MOMENT_KINDS } from '@/domain/talent/moments';
import { watchUrl } from '@/domain/view/refs';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/** One row, already formatted on the server (dates included), so nothing here depends on the clock. */
export interface MomentRow {
  key: string;
  /** `null` when the kind is unknown: the row shows under すべて only. */
  kind: MomentKind | null;
  /**
   * The date line before the kind, e.g. 「2026年10月14日・」 (— when the date is unknown);
   * the date alone when there is no kind.
   */
  dateLead: string;
  /** Empty when there is no kind. */
  kindText: string;
  title: string;
  videoId: string | null;
  value: string;
  note: string;
  /** Records only: rows that get the share button. */
  shareable: boolean;
  /** A milestone record's kind, carried as `?m=<kind>` so the share card shows it. */
  milestoneKind: string | null;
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
          {row.kindText ? <span className="text-accent">{row.kindText}</span> : null}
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

/**
 * The page's link for a record: this page, with `?m=<kind>` for a milestone so the
 * share card (page metadata → `/api/og/milestone`) shows it, and `#moments`.
 */
export function shareUrlFor(href: string, milestoneKind: string | null): string {
  const url = new URL(href);
  if (milestoneKind) url.searchParams.set('m', milestoneKind);
  else url.searchParams.delete('m');
  url.hash = 'moments';
  return url.toString();
}

type ShareStatus = 'idle' | 'copied' | 'failed';

/**
 * Shares a record: the system share sheet where there is one, otherwise the link is
 * copied and one line says so. Nothing runs until the click.
 */
async function shareRecord(
  row: MomentRow,
  labels: TalentMomentsLabels,
  talentName: string,
): Promise<ShareStatus> {
  const url = shareUrlFor(window.location.href, row.milestoneKind);
  const text = fillTemplate(labels.shareText, {
    name: talentName,
    title: row.title,
    value: row.value,
  });
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'HoloSphere', text, url });
      return 'idle';
    } catch (error) {
      // Closing the sheet is not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return 'idle';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

function MomentItem({
  row,
  labels,
  talentName,
  rowRef,
  focusable,
}: {
  row: MomentRow;
  labels: TalentMomentsLabels;
  talentName: string;
  rowRef?: (el: HTMLElement | null) => void;
  focusable: boolean;
}) {
  const [{ status, turn }, setResult] = useState<{ status: ShareStatus; turn: number }>({
    status: 'idle',
    turn: 0,
  });
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    setSharing(true);
    const next = await shareRecord(row, labels, talentName);
    setResult((last) => ({ status: next, turn: last.turn + 1 }));
    setSharing(false);
  };
  return (
    <li className="border-t border-white/14" data-testid={`moment-${row.key}`}>
      <div className="flex items-center gap-2">
        {row.videoId ? (
          <a
            ref={rowRef}
            href={watchUrl(row.videoId)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              rowClass,
              'min-w-0 flex-1 transition-colors hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none',
            )}
          >
            <RowBody row={row} />
          </a>
        ) : (
          <div
            ref={rowRef}
            tabIndex={focusable ? -1 : undefined}
            className={cn(rowClass, 'min-w-0 flex-1')}
          >
            <RowBody row={row} />
          </div>
        )}
        {row.shareable ? (
          <button
            type="button"
            aria-label={fillTemplate(labels.shareAria, { title: row.title })}
            data-testid={`moment-share-${row.key}`}
            onClick={share}
            className="grid h-11 w-11 shrink-0 place-items-center text-muted transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none"
          >
            <Icon name="share" size="md" />
          </button>
        ) : null}
      </div>
      {row.shareable ? (
        <StatusMessage turn={turn} busy={sharing} data-testid={`moment-share-status-${row.key}`}>
          {status === 'copied' ? <p className="pb-3 text-muted text-xs">{labels.copied}</p> : null}
          {status === 'failed' ? (
            <ErrorBand size="sm" busy={sharing} className="mb-3">
              {labels.copyFailed}
            </ErrorBand>
          ) : null}
        </StatusMessage>
      ) : null}
    </li>
  );
}

const rowClass =
  'grid grid-cols-[112px_minmax(0,1fr)] items-start gap-3 py-3.5 sm:grid-cols-[168px_minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:py-4';

export interface MomentsListProps {
  rows: MomentRow[];
  labels: TalentMomentsLabels;
  /** For the share text: 「{name}の記録：…」. */
  talentName: string;
  /** Start on another filter — for stories and tests. */
  initialFilter?: MomentFilter;
}

/**
 * The filter chips and the rows of 盛り上がった動画. Real `<button aria-pressed>` chips; the
 * first {@link MOMENTS_INITIAL} rows show, and 「すべて見る」 opens the rest in place and moves
 * focus to the first new row.
 */
export function MomentsList({ rows, labels, talentName, initialFilter = 'all' }: MomentsListProps) {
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
                'inline-flex h-11 items-center gap-1.5 px-3.5 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none sm:px-4 sm:text-sm',
                pressed ? 'bg-accent text-on-accent' : 'bg-white/10 text-white hover:bg-white/15',
              )}
            >
              {pressed ? <Icon name="check" /> : null}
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
              <MomentItem
                key={row.key}
                row={row}
                labels={labels}
                talentName={talentName}
                rowRef={isFirstNew ? keepFirstNew : undefined}
                focusable={isFirstNew}
              />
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
