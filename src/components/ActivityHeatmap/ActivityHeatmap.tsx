'use client';

import { useId, useState } from 'react';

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

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const WEEKDAYS = Array.from({ length: 7 }, (_, weekday) => weekday);
/** Hours labelled under the grid on a PC. */
const PC_TICKS = [0, 6, 12, 18, 23];
/** Hours labelled beside the grid on a phone. */
const PHONE_TICKS = new Set([0, 3, 6, 9, 12, 15, 18, 21]);

/** The share of the accent in a cell: faint for none, full for the busiest. */
function shade(count: number, max: number): number {
  return Math.round((0.08 + 0.85 * (max === 0 ? 0 : count / max)) * 100);
}

/**
 * 「配信の時間帯」 (#419): when streams start, by weekday and hour in Japan time. The
 * sentence above the grid comes from the data: the busiest weekday, and the hour that
 * is busiest on every day or, when the days differ, the busiest square. The weekday
 * totals are on the right. On phones the grid turns, with hours down and days across,
 * so it fits without scrolling. Selecting a square shows its count; screen readers get
 * every square's count as a table, a row per weekday and a column per hour.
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
  const number = new Intl.NumberFormat(locale);
  const max = heatmap.maxStreamCount;
  const cellAt = (weekday: number, hour: number) => heatmap.cells[weekday * 24 + hour];
  const hourLabel = (hour: number) => fillTemplate(labels.hour, { hour });
  const dayLong = (weekday: number) => labels.weekdaysLong[weekday];

  const heading = (
    <h2 id={headingId} className={SECTION_HEADING}>
      {labels.heading}
    </h2>
  );

  if (summary.busiestWeekday === null || !summary.busiestCell) {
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
  const headline =
    summary.sameBusiestHour !== null
      ? fillNodes(labels.headlineSameHour, {
          day: big(dayLong(summary.busiestWeekday)),
          hour: big(hourLabel(summary.sameBusiestHour)),
        })
      : fillNodes(labels.headlineCell, {
          day: big(dayLong(summary.busiestWeekday)),
          cell: big(
            fillTemplate(labels.cell, {
              day: dayLong(summary.busiestCell.weekday),
              hour: hourLabel(summary.busiestCell.hour),
            }),
          ),
        });

  const square = (cell: HeatmapCell, className: string) => (
    // biome-ignore lint/a11y/noStaticElementInteractions: a pointer shortcut to the count; the grid is hidden from screen readers, which get the table below.
    // biome-ignore lint/a11y/useKeyWithClickEvents: as above.
    <span
      key={`${cell.weekday}-${cell.hour}`}
      onPointerEnter={() => setSelected(cell)}
      onClick={() => setSelected(cell)}
      data-testid={`heatmap-cell-${cell.weekday}-${cell.hour}`}
      className={cn(
        className,
        'rounded-[3px]',
        selected === cell && 'outline outline-1 outline-white',
      )}
      style={{
        backgroundColor: `color-mix(in srgb, var(--hs-accent) ${shade(cell.streamCount, max)}%, transparent)`,
      }}
    />
  );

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
        {headline}
      </p>

      {/* PC: a row per weekday, the hours across, the weekday's total on the right. */}
      <div
        aria-hidden="true"
        className="mt-7 hidden md:block"
        data-testid="heatmap-grid-pc"
        onPointerLeave={() => setSelected(null)}
      >
        {WEEKDAYS.map((weekday) => (
          <div
            key={weekday}
            className="mb-1 grid grid-cols-[40px_minmax(0,1fr)_90px] items-center gap-3"
          >
            <span className="text-muted text-sm">{labels.weekdays[weekday]}</span>
            <span className="grid grid-cols-24 gap-[3px]">
              {HOURS.map((hour) => square(cellAt(weekday, hour), 'h-[30px]'))}
            </span>
            <span
              className="text-right text-sm tabular-nums"
              data-testid={`heatmap-total-${weekday}`}
            >
              {number.format(summary.weekdayTotals[weekday])}
              <span className="text-muted text-xs">{labels.countUnit}</span>
            </span>
          </div>
        ))}
        <div className="mt-1 grid grid-cols-[40px_minmax(0,1fr)_90px] gap-3">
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
      <div aria-hidden="true" className="mt-6 md:hidden" data-testid="heatmap-grid-phone">
        <div className="grid grid-cols-[40px_repeat(7,minmax(0,1fr))] gap-[3px] pb-1">
          <span />
          {WEEKDAYS.map((weekday) => (
            <span key={weekday} className="text-center text-muted text-xs">
              {labels.weekdays[weekday]}
            </span>
          ))}
        </div>
        {HOURS.map((hour) => (
          <div
            key={hour}
            className="mb-[3px] grid grid-cols-[40px_repeat(7,minmax(0,1fr))] gap-[3px]"
          >
            <span className="text-muted text-xs leading-[14px]">
              {PHONE_TICKS.has(hour) ? fillTemplate(labels.hourTick, { hour }) : ''}
            </span>
            {WEEKDAYS.map((weekday) => square(cellAt(weekday, hour), 'h-[14px]'))}
          </div>
        ))}
      </div>

      <p className="mt-3 min-h-5 text-sm" aria-hidden="true" data-testid="heatmap-readout">
        {selected
          ? fillTemplate(labels.readout, {
              day: dayLong(selected.weekday),
              hour: hourLabel(selected.hour),
              count: number.format(selected.streamCount),
            })
          : ''}
      </p>
      <p className="mt-1 text-muted text-xs md:text-[13px]">
        <span className="hidden md:inline">{labels.caption}</span>
        <span className="md:hidden">{labels.captionPhone}</span>
        {asOf ? <span data-testid="heatmap-as-of">{asOf}</span> : null}
      </p>

      <VisuallyHidden>
        <table>
          <caption>{labels.tableCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{labels.tableDay}</th>
              {HOURS.map((hour) => (
                <th key={hour} scope="col">
                  {hourLabel(hour)}
                </th>
              ))}
              <th scope="col">{labels.tableTotal}</th>
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((weekday) => (
              <tr key={weekday} data-testid={`heatmap-table-row-${weekday}`}>
                <th scope="row">{dayLong(weekday)}</th>
                {HOURS.map((hour) => (
                  <td key={hour}>{number.format(cellAt(weekday, hour).streamCount)}</td>
                ))}
                <td>{number.format(summary.weekdayTotals[weekday])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </VisuallyHidden>
    </section>
  );
}
