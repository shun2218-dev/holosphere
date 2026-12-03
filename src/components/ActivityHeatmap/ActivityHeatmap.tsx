'use client';

import { type KeyboardEvent, useId, useState } from 'react';

import { LEAD_FIGURE, SECTION_HEADING, SECTION_LEAD } from '@/components/ui/type-scale';
import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import {
  type ActivityHeatmap as ActivityHeatmapData,
  type HeatmapCell,
  summarizeHeatmap,
} from '@/domain/heatmap';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillNodes } from '@/utils/fill-nodes';
import { fillTemplate } from '@/utils/template';

export type ActivityHeatmapLabels = Dictionary['activity']['heatmap'];

export interface ActivityHeatmapProps {
  /**
   * The prebuilt 7 × 24 grid (from the `activity_heatmap` snapshot), never the raw
   * stream rows: at ~70k streams those once bloated the page by tens of MB.
   */
  heatmap: ActivityHeatmapData;
  /** ISO time the snapshot was computed, shown as "data as of". */
  computedAt?: string | null;
  labels: ActivityHeatmapLabels;
  locale: Locale;
  className?: string;
}

const HOUR_COUNT = 24;
const HOURS = Array.from({ length: HOUR_COUNT }, (_, hour) => hour);
const WEEKDAYS = Array.from({ length: 7 }, (_, weekday) => weekday);
/** Hours labelled under the grid on a PC. */
const PC_TICKS = [0, 6, 12, 18, 23];
/** Hours labelled beside the grid on a phone. */
const PHONE_TICKS = new Set([0, 3, 6, 9, 12, 15, 18, 21]);
/** The PC rows: the weekday, the hours, and the total, wide enough for 「15,039 streams」 on one line. */
const PC_COLUMNS: Record<Locale, string> = {
  ja: 'grid-cols-[40px_minmax(0,1fr)_90px]',
  en: 'grid-cols-[40px_minmax(0,1fr)_120px]',
};

/** The share of the accent in a cell: faint for none, full for the busiest. */
function shade(count: number, max: number): number {
  return Math.round((0.08 + 0.85 * (max === 0 ? 0 : count / max)) * 100);
}

/** On a PC the hours go across; on a phone the grid is turned and they go down. */
type Orientation = 'across' | 'down';

interface Position {
  weekday: number;
  hour: number;
}

const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/**
 * Where an arrow key moves to. The arrows follow the grid as drawn: on a PC, left and
 * right change the hour; on a phone, up and down do. Home and End go to the ends of
 * the row. Null for any other key.
 */
export function moveInHeatmap(
  from: Position,
  key: string,
  orientation: Orientation,
): Position | null {
  const hourKeys =
    orientation === 'across' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  const dayKeys = orientation === 'across' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
  if (key === hourKeys[0]) return { ...from, hour: clamp(from.hour - 1, HOUR_COUNT - 1) };
  if (key === hourKeys[1]) return { ...from, hour: clamp(from.hour + 1, HOUR_COUNT - 1) };
  if (key === dayKeys[0]) return { ...from, weekday: clamp(from.weekday - 1, 6) };
  if (key === dayKeys[1]) return { ...from, weekday: clamp(from.weekday + 1, 6) };
  if (orientation === 'across') {
    if (key === 'Home') return { ...from, hour: 0 };
    if (key === 'End') return { ...from, hour: HOUR_COUNT - 1 };
  } else {
    if (key === 'Home') return { ...from, weekday: 0 };
    if (key === 'End') return { ...from, weekday: 6 };
  }
  return null;
}

/**
 * 「配信の時間帯」 (#419): when streams start, by weekday and hour in Japan time. The
 * sentence above the grid comes from the data: the busiest weekday (all of them, when
 * they tie), and the hour that is busiest on every day or, when the days differ, the
 * busiest square. The weekday totals are on the right. On phones the grid turns, with
 * hours down and days across, so it fits without scrolling.
 *
 * The grid is one tab stop (#419 review): the arrow keys move between squares (a
 * roving tabindex), and the square in focus shows its count, as a pointer does. Each
 * square is a grid cell named with its weekday, hour and count, so a screen reader
 * gets every number from the same grid.
 */
export function ActivityHeatmap({
  heatmap,
  computedAt,
  labels,
  locale,
  className,
}: ActivityHeatmapProps) {
  const headingId = useId();
  const [selected, setSelected] = useState<HeatmapCell | null>(null);
  const summary = summarizeHeatmap(heatmap);
  // The square that takes the focus when the grid is tabbed into.
  const [active, setActive] = useState<Position>(() =>
    summary.busiestCell
      ? { weekday: summary.busiestCell.weekday, hour: summary.busiestCell.hour }
      : { weekday: 0, hour: 0 },
  );
  const number = new Intl.NumberFormat(locale);
  const max = heatmap.maxStreamCount;
  const cellAt = (weekday: number, hour: number) => heatmap.cells[weekday * HOUR_COUNT + hour];
  const hourLabel = (hour: number) => fillTemplate(labels.hour, { hour });
  const dayLong = (weekday: number) => labels.weekdaysLong[weekday];
  const readout = (cell: HeatmapCell) =>
    fillTemplate(labels.readout, {
      day: dayLong(cell.weekday),
      hour: hourLabel(cell.hour),
      count: number.format(cell.streamCount),
    });

  const heading = (
    <h2 id={headingId} className={SECTION_HEADING}>
      {labels.heading}
    </h2>
  );

  const [firstBusiest] = summary.busiestWeekdays;
  if (firstBusiest === undefined || !summary.busiestCell) {
    return (
      <section aria-labelledby={headingId} className={className} data-testid="activity-heatmap">
        {heading}
        <p className="mt-4 text-muted" data-testid="heatmap-empty">
          {labels.empty}
        </p>
      </section>
    );
  }

  const big = (text: string) => <span className={LEAD_FIGURE}>{text}</span>;
  // 「土曜、日曜」 / "Saturday and Sunday" when the busiest days tie.
  const days = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
    summary.busiestWeekdays.map(dayLong),
  );
  const daySentence = fillNodes(
    summary.busiestWeekdays.length > 1 ? labels.headlineDays : labels.headlineDay,
    { day: big(days) },
  );
  const hourSentence =
    summary.sameBusiestHour !== null
      ? fillNodes(labels.headlineSameHour, { hour: big(hourLabel(summary.sameBusiestHour)) })
      : fillNodes(labels.headlineCell, {
          cell: big(
            fillTemplate(labels.cell, {
              day: dayLong(summary.busiestCell.weekday),
              hour: hourLabel(summary.busiestCell.hour),
            }),
          ),
        });

  const onGridKey = (event: KeyboardEvent<HTMLDivElement>, orientation: Orientation) => {
    const next = moveInHeatmap(active, event.key, orientation);
    if (!next) return;
    event.preventDefault();
    setActive(next);
    setSelected(cellAt(next.weekday, next.hour));
    event.currentTarget
      .querySelector<HTMLElement>(`[data-cell="${next.weekday}-${next.hour}"]`)
      ?.focus();
  };

  const square = (cell: HeatmapCell, className: string) => {
    const isActive = cell.weekday === active.weekday && cell.hour === active.hour;
    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: the grid handles the keys (roving tabindex).
      <span
        key={`${cell.weekday}-${cell.hour}`}
        role="gridcell"
        tabIndex={isActive ? 0 : -1}
        aria-label={readout(cell)}
        aria-selected={selected === cell}
        data-cell={`${cell.weekday}-${cell.hour}`}
        onFocus={() => {
          setActive({ weekday: cell.weekday, hour: cell.hour });
          setSelected(cell);
        }}
        onPointerEnter={() => setSelected(cell)}
        onClick={() => setSelected(cell)}
        data-testid={`heatmap-cell-${cell.weekday}-${cell.hour}`}
        className={cn(
          className,
          'rounded-[3px] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
          selected === cell && 'outline outline-1 outline-white',
        )}
        style={{
          backgroundColor: `color-mix(in srgb, var(--hs-accent) ${shade(cell.streamCount, max)}%, transparent)`,
        }}
      />
    );
  };

  const asOf = computedAt
    ? fillTemplate(labels.asOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          timeZone: 'Asia/Tokyo',
        }).format(new Date(computedAt)),
      })
    : null;

  return (
    <section aria-labelledby={headingId} className={className} data-testid="activity-heatmap">
      {heading}
      <p className={cn(SECTION_LEAD, 'mt-3 md:mt-3.5')} data-testid="heatmap-headline">
        {daySentence}
        {hourSentence}
      </p>

      {/* PC: a row per weekday, the hours across, the weekday's total on the right. */}
      <div className="mt-7 hidden md:block" onPointerLeave={() => setSelected(null)}>
        <div
          role="grid"
          aria-label={labels.gridAria}
          onKeyDown={(event) => onGridKey(event, 'across')}
          data-testid="heatmap-grid-pc"
        >
          {WEEKDAYS.map((weekday) => (
            // biome-ignore lint/a11y/useFocusableInteractive: a grid (roving tabindex): only the squares take the focus, one at a time.
            <div
              key={weekday}
              role="row"
              className={cn('mb-1 grid items-center gap-3', PC_COLUMNS[locale])}
            >
              {/* biome-ignore lint/a11y/useFocusableInteractive: a grid (roving tabindex): only the squares take the focus, one at a time. */}
              <span role="rowheader" className="text-muted text-sm">
                <span aria-hidden="true">{labels.weekdays[weekday]}</span>
                <VisuallyHidden>{dayLong(weekday)}</VisuallyHidden>
              </span>
              <span className="grid grid-cols-24 gap-[3px]">
                {HOURS.map((hour) => square(cellAt(weekday, hour), 'h-[30px]'))}
              </span>
              {/* biome-ignore lint/a11y/useFocusableInteractive: the total is read with its row; a grid (roving tabindex): only the squares take the focus, one at a time. */}
              <span
                role="gridcell"
                className="whitespace-nowrap text-right text-sm tabular-nums"
                data-testid={`heatmap-total-${weekday}`}
              >
                <VisuallyHidden>{labels.totalPrefix}</VisuallyHidden>
                {number.format(summary.weekdayTotals[weekday])}
                <span className="text-muted text-xs">{labels.countUnit}</span>
              </span>
            </div>
          ))}
        </div>
        <div aria-hidden="true" className={cn('mt-1 grid gap-3', PC_COLUMNS[locale])}>
          <span />
          <span className="flex justify-between text-muted text-xs">
            {PC_TICKS.map((hour) => (
              <span key={hour}>{fillTemplate(labels.hourTick, { hour })}</span>
            ))}
          </span>
          <span />
        </div>
      </div>

      {/* Phone: turned, so the hours go down and the weekdays across. */}
      <div className="mt-6 md:hidden">
        <div
          aria-hidden="true"
          className="grid grid-cols-[40px_repeat(7,minmax(0,1fr))] gap-[3px] pb-1"
        >
          <span />
          {WEEKDAYS.map((weekday) => (
            <span key={weekday} className="text-center text-muted text-xs">
              {labels.weekdays[weekday]}
            </span>
          ))}
        </div>
        <div
          role="grid"
          aria-label={labels.gridAria}
          onKeyDown={(event) => onGridKey(event, 'down')}
          data-testid="heatmap-grid-phone"
        >
          {HOURS.map((hour) => (
            // biome-ignore lint/a11y/useFocusableInteractive: a grid (roving tabindex): only the squares take the focus, one at a time.
            <div
              key={hour}
              role="row"
              className="mb-[3px] grid grid-cols-[40px_repeat(7,minmax(0,1fr))] gap-[3px]"
            >
              {/* biome-ignore lint/a11y/useFocusableInteractive: a grid (roving tabindex): only the squares take the focus, one at a time. */}
              <span role="rowheader" className="text-muted text-xs leading-[14px]">
                <span aria-hidden="true">
                  {PHONE_TICKS.has(hour) ? fillTemplate(labels.hourTick, { hour }) : ''}
                </span>
                <VisuallyHidden>{hourLabel(hour)}</VisuallyHidden>
              </span>
              {WEEKDAYS.map((weekday) => square(cellAt(weekday, hour), 'h-[14px]'))}
            </div>
          ))}
        </div>
      </div>

      <p className="mt-3 min-h-5 text-sm" aria-hidden="true" data-testid="heatmap-readout">
        {selected ? readout(selected) : ''}
      </p>
      <p className="mt-1 text-muted text-xs md:text-[13px]">
        <span className="hidden md:inline">{labels.caption}</span>
        <span className="md:hidden">{labels.captionPhone}</span>
        {asOf ? <span data-testid="heatmap-as-of">{asOf}</span> : null}
      </p>
    </section>
  );
}
