'use client';

import { type KeyboardEvent, useId, useState } from 'react';

import { LEAD_FIGURE, SECTION_HEADING, SECTION_LEAD } from '@/components/ui/type-scale';
import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import {
  type ActivityHeatmap as ActivityHeatmapData,
  type HeatmapCell,
  summarizeHeatmap,
} from '@/domain/heatmap';
import { formatClock, hoursApart, type ShiftedHour, shiftJapanHour } from '@/domain/viewer-time';
import { useViewerZone } from '@/hooks/useViewerZone';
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
  /**
   * For stories and tests: the viewer's time zone instead of the browser's (null for
   * none). Only the English site shows the viewer's time (#431).
   */
  timeZone?: string | null;
  className?: string;
}

const HOUR_COUNT = 24;
const HOURS = Array.from({ length: HOUR_COUNT }, (_, hour) => hour);
const WEEKDAYS = Array.from({ length: 7 }, (_, weekday) => weekday);
/** Hours labelled under the grid on a PC, and beside it on a phone. */
const TICKS = [0, 3, 6, 9, 12, 15, 18, 21];
/** The PC rows: the weekday, the hours, and the total, wide enough for 「15,039 streams」 on one line. */
const PC_COLUMNS: Record<Locale, string> = {
  ja: 'grid-cols-[40px_minmax(0,1fr)_90px]',
  en: 'grid-cols-[40px_minmax(0,1fr)_120px]',
};

/** The share of the accent in a cell: faint for none, full for the busiest. */
function shade(count: number, max: number): number {
  return Math.round((0.08 + 0.85 * (max === 0 ? 0 : count / max)) * 100);
}

/** 「‹」 for the day before on the viewer's clock, 「›」 for the day after. */
function dayMark(shifted: ShiftedHour): string {
  return shifted.dayShift < 0 ? '‹' : shifted.dayShift > 0 ? '›' : '';
}

/** "8a", "10:30p": the viewer's time under a PC tick. */
function compactClock(minutes: number, locale: Locale): string {
  return formatClock(minutes, locale)
    .replace(/\s*AM$/, 'a')
    .replace(/\s*PM$/, 'p');
}

/**
 * The example for the caption's 「‹」 or 「›」: one of the labelled hours that falls on
 * another day for the viewer (#449 review), so the caption only explains a mark that
 * is on screen. Monday 6:00 in Japan is Sunday 4 PM in New York; for a viewer ahead of
 * Japan, Sunday's last marked hour becomes Monday. Null when no label has a mark
 * (Darwin, half an hour ahead).
 */
export function exampleHour(
  ticks: readonly number[],
  minutesBehindJapan: number,
): { weekday: number; hour: number } | null {
  const marked = ticks.filter((hour) => shiftJapanHour(0, hour, minutesBehindJapan).dayShift !== 0);
  if (marked.length === 0) return null;
  if (minutesBehindJapan > 0) {
    return { weekday: 0, hour: marked.includes(6) ? 6 : marked[0] };
  }
  return { weekday: 6, hour: marked[marked.length - 1] };
}

/**
 * The PC axis as before #431: on `/ja`, and on `/en` for a viewer on Japan's clock or
 * without JavaScript. Each label sits at the left edge of its hour's column, in the
 * same 24-column grid as the squares (#450). A viewer with another clock gets every 3
 * hours under its column.
 */
const PC_TICKS_JAPAN = [0, 6, 12, 18, 23];
/**
 * The viewer's busiest hour, on its own line: large, but within the line's height, so
 * the room kept for it (in lines) holds.
 */
const LOCAL_FIGURE = 'font-light text-[26px] leading-none tracking-[-0.02em] md:text-[30px]';
/** The phone grid without and with the viewer's column on the right. */
const PHONE_COLUMNS = 'grid-cols-[40px_repeat(7,minmax(0,1fr))]';
const PHONE_COLUMNS_WITH_ZONE = 'grid-cols-[40px_repeat(7,minmax(0,1fr))_56px]';
/** Before hydration, the head script's attribute decides; after it, the zone does. */
const PHONE_COLUMNS_RESERVED = `${PHONE_COLUMNS} viewer-other:grid-cols-[40px_repeat(7,minmax(0,1fr))_56px]`;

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
  timeZone,
  className,
}: ActivityHeatmapProps) {
  const headingId = useId();
  // Null in the first HTML: the grid is Japan's, and the viewer's clock is added after
  // load. The squares never move: only the labels are added.
  const zone = useViewerZone(locale, timeZone);
  // The English site keeps room for the viewer's clock, so the page doesn't move.
  const reserve = locale === 'en';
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
    fillTemplate(cell.streamCount === 1 ? labels.readoutOne : labels.readout, {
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

  const busiestHour = summary.sameBusiestHour ?? summary.busiestCell.hour;
  // The busiest hour is labelled too, on the English site, beside the viewer's clock.
  // In order: a label placed before the one ahead of it would start a new grid row.
  const ticks =
    reserve && !TICKS.includes(busiestHour) ? [...TICKS, busiestHour].sort((a, b) => a - b) : TICKS;
  const isTick = (hour: number) => ticks.includes(hour);
  const shift = (weekday: number, hour: number) =>
    zone ? shiftJapanHour(weekday, hour, zone.minutesBehindJapan) : null;
  // "8 AM": the busiest hour for the viewer. Its weekday too when it is a single square.
  // The day is said in words, not with 「‹」, so a screen reader reads it (#449 review).
  const busiestLocal = (() => {
    const shifted = shift(summary.busiestCell.weekday, busiestHour);
    if (!shifted) return null;
    const time = formatClock(shifted.minutes, locale);
    if (summary.sameBusiestHour === null) return `${dayLong(shifted.weekday)} ${time}`;
    if (shifted.dayShift === 0) return time;
    return fillTemplate(shifted.dayShift < 0 ? labels.localDayBefore : labels.localDayAfter, {
      time,
    });
  })();
  // "22:00" or "Saturday 13:00": the busiest hour in Japan, as the sentence above says it.
  const busiestJapan =
    summary.sameBusiestHour !== null
      ? hourLabel(busiestHour)
      : fillTemplate(labels.cell, {
          day: dayLong(summary.busiestCell.weekday),
          hour: hourLabel(busiestHour),
        });
  // The viewer's label next to the busiest hour's would touch it below 1280px, and at
  // any width when the labels carry minutes (India): it is left out there (#449 review).
  const crowdsBusiest = (hour: number) =>
    hour !== busiestHour && Math.abs(hour - busiestHour) === 1;
  const minutesInLabels = zone !== null && zone.minutesBehindJapan % 60 !== 0;
  // The PC labels on screen: all of them from 1280px; below it, without the neighbour.
  const pcTicksWide = ticks.filter((hour) => !(crowdsBusiest(hour) && minutesInLabels));
  const pcTicksNarrow = ticks.filter((hour) => !crowdsBusiest(hour));
  const localCaption = (() => {
    if (!zone) return null;
    const sign = zone.minutesBehindJapan > 0 ? '−' : '+';
    const vars = {
      city: zone.city,
      offset: `${sign}${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(hoursApart(zone))}h`,
    };
    // Only when a label on screen has a mark, with that label as the example.
    const daySentence = (shown: readonly number[]) => {
      const example = exampleHour(shown, zone.minutesBehindJapan);
      if (!example) return '';
      const shifted = shiftJapanHour(example.weekday, example.hour, zone.minutesBehindJapan);
      return fillTemplate(shifted.dayShift < 0 ? labels.dayBefore : labels.dayAfter, {
        japan: `${dayLong(example.weekday)} ${hourLabel(example.hour)}`,
        local: `${dayLong(shifted.weekday)} ${formatClock(shifted.minutes, locale)}`,
      });
    };
    return {
      pc: fillTemplate(labels.captionLocal, vars).trim(),
      // Below 1280px the PC axis has fewer labels, so its example can differ (#449 review).
      pcDayNarrow: daySentence(pcTicksNarrow),
      pcDayWide: daySentence(pcTicksWide),
      // The phone has every label.
      phone: (fillTemplate(labels.captionLocalPhone, vars) + daySentence(ticks)).trim(),
    };
  })();
  // A square's name, with the viewer's weekday and time when their clock differs, so a
  // screen reader gets what the labels show (#449 review).
  const cellName = (cell: HeatmapCell) => {
    const shifted = shift(cell.weekday, cell.hour);
    return shifted
      ? readout(cell) +
          fillTemplate(labels.readoutLocal, {
            local: `${dayLong(shifted.weekday)} ${formatClock(shifted.minutes, locale)}`,
          })
      : readout(cell);
  };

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

  // The phone grid has a column on the right for the viewer's clock: on the English
  // site, for a viewer whose clock differs from Japan's. Viewers on Japan's clock, and
  // without JavaScript, see the grid as it was.
  const phoneColumns = !reserve
    ? PHONE_COLUMNS
    : zone
      ? PHONE_COLUMNS_WITH_ZONE
      : PHONE_COLUMNS_RESERVED;
  // Shown for a viewer with another clock: known from the zone after hydration, and
  // from the head script's attribute before it.
  const forOther = (shown: 'block' | 'grid' | 'inline') =>
    zone
      ? shown
      : shown === 'block'
        ? 'hidden viewer-other:block'
        : shown === 'grid'
          ? 'hidden viewer-other:grid'
          : 'hidden viewer-other:inline';
  const forJapan = zone ? 'hidden' : 'viewer-other:hidden';
  // "10 AM ‹": the viewer's time beside a phone tick.
  const phoneLocal = (hour: number) => {
    const shifted = isTick(hour) ? shift(0, hour) : null;
    if (!shifted) return '';
    const mark = dayMark(shifted);
    return `${formatClock(shifted.minutes, locale)}${mark ? ` ${mark}` : ''}`;
  };

  const square = (cell: HeatmapCell, className: string) => {
    const isActive = cell.weekday === active.weekday && cell.hour === active.hour;
    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: the grid handles the keys (roving tabindex).
      <span
        key={`${cell.weekday}-${cell.hour}`}
        role="gridcell"
        tabIndex={isActive ? 0 : -1}
        aria-label={cellName(cell)}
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
        {/* Japanese breaks anywhere, even inside 「時間」: this sentence goes to the next
            line as a whole when it doesn't fit. English breaks between words. */}
        <span className={cn(locale === 'ja' && 'inline-block')} data-testid="heatmap-headline-hour">
          {hourSentence}
        </span>
      </p>
      {reserve ? (
        // The busiest hour on the viewer's clock, on its own line with its room kept
        // (two lines on a phone), so the grid below never moves when it fills in.
        <p
          className={cn(
            SECTION_LEAD,
            'text-accent',
            zone
              ? 'block min-h-[2lh] md:min-h-[1lh]'
              : 'hidden viewer-other:block viewer-other:min-h-[2lh] md:viewer-other:min-h-[1lh]',
          )}
          data-testid="heatmap-headline-local"
        >
          {busiestLocal
            ? fillNodes(labels.headlineLocal, {
                japan: busiestJapan,
                local: <span className={LOCAL_FIGURE}>{busiestLocal}</span>,
              })
            : null}
        </p>
      ) : null}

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
                <span className="text-muted text-xs">
                  {summary.weekdayTotals[weekday] === 1 ? labels.countUnitOne : labels.countUnit}
                </span>
              </span>
            </div>
          ))}
        </div>
        {/* The hours as before #431. On /en, only for a viewer on Japan's clock or
            without JavaScript. */}
        <div
          aria-hidden="true"
          className={cn('mt-1 grid gap-3', PC_COLUMNS[locale], reserve && forJapan)}
          data-testid="heatmap-axis-pc"
        >
          <span />
          <span
            className="grid grid-cols-24 gap-[3px] text-muted text-xs"
            data-testid="heatmap-axis-pc-hours"
          >
            {PC_TICKS_JAPAN.map((hour) => (
              <span key={hour} style={{ gridColumnStart: hour + 1 }} className="whitespace-nowrap">
                {fillTemplate(labels.hourTick, { hour })}
              </span>
            ))}
          </span>
          <span />
        </div>
        {reserve ? (
          // For a viewer with another clock: Japan's hours, every 3 hours and the
          // busiest, each under its column; then the same hours on their clock.
          <div
            aria-hidden="true"
            className={cn('mt-1 gap-x-3 gap-y-1', PC_COLUMNS[locale], forOther('grid'))}
            data-testid="heatmap-axis-pc-other"
          >
            <span className="text-muted text-xs">{labels.axisJapan}</span>
            <span className="grid grid-cols-24 gap-[3px] text-muted text-xs">
              {ticks.map((hour) => (
                <span
                  key={hour}
                  style={{ gridColumnStart: hour + 1 }}
                  className={cn(
                    'whitespace-nowrap',
                    hour === busiestHour && 'font-medium text-ink',
                  )}
                >
                  {fillTemplate(labels.hourTickPc, { hour })}
                </span>
              ))}
            </span>
            <span />
            <span className="text-accent text-xs">{zone ? labels.axisLocal : ''}</span>
            <span
              className="grid min-h-[1lh] grid-cols-24 gap-[3px] text-accent text-xs"
              data-testid="heatmap-local-axis-pc"
            >
              {ticks.map((hour) => {
                const shifted = shift(0, hour);
                if (!shifted) return null;
                const crowded = crowdsBusiest(hour);
                if (crowded && minutesInLabels) return null;
                return (
                  <span
                    key={hour}
                    style={{ gridColumnStart: hour + 1 }}
                    className={cn(
                      'whitespace-nowrap',
                      hour === busiestHour && 'font-medium',
                      crowded && 'hidden xl:block',
                    )}
                  >
                    {dayMark(shifted)}
                    {compactClock(shifted.minutes, locale)}
                  </span>
                );
              })}
            </span>
            <span />
          </div>
        ) : null}
      </div>

      {/* Phone: turned, so the hours go down and the weekdays across. */}
      <div className="mt-6 md:hidden">
        <div aria-hidden="true" className={cn('grid gap-[3px] pb-1', phoneColumns)}>
          <span>
            {reserve ? (
              <span className={cn('text-muted text-xs', forOther('inline'))}>
                {labels.axisJapan}
              </span>
            ) : null}
          </span>
          {WEEKDAYS.map((weekday) => (
            <span key={weekday} className="text-center text-muted text-xs">
              {reserve ? (
                <>
                  {/* One letter when the right column takes room (HT-sp). */}
                  <span className={forJapan}>{labels.weekdays[weekday]}</span>
                  <span className={forOther('inline')}>{labels.weekdaysNarrow[weekday]}</span>
                </>
              ) : (
                labels.weekdays[weekday]
              )}
            </span>
          ))}
          {reserve ? (
            <span className={cn('text-right text-accent text-xs', forOther('block'))}>
              {zone ? labels.axisLocal : ''}
            </span>
          ) : null}
        </div>
        <div
          role="grid"
          aria-label={labels.gridAria}
          onKeyDown={(event) => onGridKey(event, 'down')}
          data-testid="heatmap-grid-phone"
        >
          {HOURS.map((hour) => (
            // biome-ignore lint/a11y/useFocusableInteractive: a grid (roving tabindex): only the squares take the focus, one at a time.
            <div key={hour} role="row" className={cn('mb-[3px] grid gap-[3px]', phoneColumns)}>
              {/* biome-ignore lint/a11y/useFocusableInteractive: a grid (roving tabindex): only the squares take the focus, one at a time. */}
              <span
                role="rowheader"
                className={cn(
                  'text-muted text-xs leading-[14px]',
                  reserve &&
                    hour === busiestHour &&
                    (zone
                      ? 'font-medium text-ink'
                      : 'viewer-other:font-medium viewer-other:text-ink'),
                )}
              >
                <span aria-hidden="true">
                  {TICKS.includes(hour) ? fillTemplate(labels.hourTick, { hour }) : ''}
                  {/* The busiest hour is labelled too, beside the viewer's clock. */}
                  {isTick(hour) && !TICKS.includes(hour) ? (
                    <span className={forOther('inline')}>
                      {fillTemplate(labels.hourTick, { hour })}
                    </span>
                  ) : null}
                </span>
                <VisuallyHidden>{hourLabel(hour)}</VisuallyHidden>
              </span>
              {WEEKDAYS.map((weekday) => square(cellAt(weekday, hour), 'h-[14px]'))}
              {reserve ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'whitespace-nowrap text-right text-accent text-xs leading-[14px]',
                    hour === busiestHour && 'font-medium',
                    forOther('block'),
                  )}
                  data-testid={`heatmap-local-hour-${hour}`}
                >
                  {phoneLocal(hour)}
                </span>
              ) : null}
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
      {reserve ? (
        <p
          // The room is kept after it fills in too, so a short caption doesn't pull the
          // page up (#449 review).
          className={cn(
            'mt-1 text-accent text-xs md:text-[13px]',
            zone
              ? 'block min-h-[3lh] md:min-h-[2lh]'
              : 'hidden viewer-other:block viewer-other:min-h-[3lh] md:viewer-other:min-h-[2lh]',
          )}
          data-testid="heatmap-local-caption"
        >
          {localCaption ? (
            <>
              <span className="hidden md:inline">
                {localCaption.pc}
                {localCaption.pcDayNarrow === localCaption.pcDayWide ? (
                  localCaption.pcDayWide
                ) : (
                  <>
                    <span className="xl:hidden">{localCaption.pcDayNarrow}</span>
                    <span className="hidden xl:inline">{localCaption.pcDayWide}</span>
                  </>
                )}
              </span>
              <span className="md:hidden">{localCaption.phone}</span>
            </>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}
