'use client';

import { useMemo, useState } from 'react';

import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import type { ActivityHeatmap as ActivityHeatmapData, HeatmapCell } from '@/domain/heatmap';

export interface ActivityHeatmapProps {
  /**
   * Prebuilt grid from `buildActivityHeatmap`, computed on the server — the raw
   * stream rows must never cross into the client payload (at ~70k streams they
   * once bloated the page by tens of MB). Both metrics live in each cell, so
   * the toggle needs no recomputation.
   */
  heatmap: ActivityHeatmapData;
  className?: string;
}

type Metric = 'streams' | 'minutes';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21];

// SVG geometry. The grid is rendered at intrinsic size and scaled responsively
// via the viewBox; a min-width keeps labels legible on narrow screens.
const CELL = 22;
const LEFT = 38;
const TOP = 6;
const BOTTOM = 20;
const COLS = 24;
const ROWS = 7;
const GRID_W = COLS * CELL;
const GRID_H = ROWS * CELL;
const VIEW_W = LEFT + GRID_W;
const VIEW_H = TOP + GRID_H + BOTTOM;
const FILL = '#e879f9'; // fuchsia-400, the brand accent

const pad2 = (n: number): string => String(n).padStart(2, '0');

function formatMinutes(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

const cellValue = (cell: HeatmapCell, metric: Metric): number =>
  metric === 'streams' ? cell.streamCount : cell.liveMinutes;

const chipClass = (active: boolean): string =>
  `rounded-full px-3 py-1 text-sm transition ${
    active ? 'bg-white text-black' : 'bg-white/10 text-white/70 hover:bg-white/20'
  }`;

/**
 * The "Hololive Live-Clock" — a weekday × hour-of-day heatmap of stream activity
 * in JST. The grid arrives prebuilt (see `ActivityHeatmapProps.heatmap`); this
 * component owns only the metric toggle, the hover readout, and the SVG
 * rendering. Screen readers get a concise summary (svg `aria-label`) plus a
 * per-weekday data table.
 */
export function ActivityHeatmap({ heatmap, className }: ActivityHeatmapProps) {
  const [metric, setMetric] = useState<Metric>('streams');
  const [hovered, setHovered] = useState<HeatmapCell | null>(null);

  // The snapshot-backed heatmap (UI_SPEC §3.4) carries stream volume only — no
  // live-minutes — so the minutes metric is shown only when the grid actually has
  // minutes. With none, `metric` stays 'streams' (its toggle isn't rendered), so a
  // "0 minutes" is never displayed (principle 3 / R6 — 0 would be a lie).
  const hasMinutes = heatmap.maxLiveMinutes > 0;
  const effectiveMetric: Metric = hasMinutes ? metric : 'streams';
  const max = effectiveMetric === 'streams' ? heatmap.maxStreamCount : heatmap.maxLiveMinutes;
  const hasData = heatmap.maxStreamCount > 0;

  // Per-weekday rollups for the screen-reader table.
  const perDay = useMemo(
    () =>
      WEEKDAYS.map((label, weekday) => {
        const dayCells = heatmap.cells.filter((c) => c.weekday === weekday);
        const totalStreams = dayCells.reduce((s, c) => s + c.streamCount, 0);
        const totalMinutes = dayCells.reduce((s, c) => s + c.liveMinutes, 0);
        const busiest = dayCells.reduce(
          (best, c) => (c.streamCount > best.streamCount ? c : best),
          dayCells[0],
        );
        return { label, totalStreams, totalMinutes, busiest };
      }),
    [heatmap],
  );

  const peak = useMemo(
    () =>
      heatmap.cells.reduce(
        (best, c) => (c.streamCount > best.streamCount ? c : best),
        heatmap.cells[0],
      ),
    [heatmap],
  );

  const ariaLabel = hasData
    ? `Stream activity heatmap by weekday and hour, JST. Busiest slot: ${WEEKDAYS[peak.weekday]} ${pad2(peak.hour)}:00 with ${peak.streamCount} streams.`
    : 'Stream activity heatmap by weekday and hour, JST. No activity to display.';

  return (
    <figure className={className} data-testid="activity-heatmap">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {hasMinutes ? (
          <div className="flex gap-2" role="group" aria-label="Heatmap metric">
            {(['streams', 'minutes'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                aria-pressed={metric === m}
                data-testid={`heatmap-metric-${m}`}
                className={chipClass(metric === m)}
              >
                {m === 'streams' ? 'Streams' : 'Live-minutes'}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        <p className="text-xs text-white/50" aria-hidden="true">
          times in JST
        </p>
      </div>

      <p
        className="mb-2 h-5 text-xs text-white/70"
        data-testid="heatmap-readout"
        aria-hidden="true"
      >
        {hovered
          ? hasMinutes
            ? `${WEEKDAYS[hovered.weekday]} ${pad2(hovered.hour)}:00 · ${hovered.streamCount} streams · ${formatMinutes(hovered.liveMinutes)}`
            : `${WEEKDAYS[hovered.weekday]} ${pad2(hovered.hour)}:00 · ${hovered.streamCount} streams`
          : 'Hover a cell for details'}
      </p>

      {!hasData ? (
        <p className="py-8 text-center text-sm text-white/50" data-testid="heatmap-empty">
          No stream activity to display.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <svg
            role="img"
            aria-label={ariaLabel}
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            className="w-full"
            style={{ minWidth: 460 }}
            onMouseLeave={() => setHovered(null)}
          >
            {WEEKDAYS.map((label, weekday) => (
              <text
                key={label}
                x={LEFT - 8}
                y={TOP + weekday * CELL + CELL / 2 + 4}
                textAnchor="end"
                fontSize={11}
                fill="rgba(255,255,255,0.5)"
              >
                {label}
              </text>
            ))}
            {HOUR_TICKS.map((hour) => (
              <text
                key={hour}
                x={LEFT + hour * CELL + CELL / 2}
                y={TOP + GRID_H + 14}
                textAnchor="middle"
                fontSize={10}
                fill="rgba(255,255,255,0.4)"
              >
                {hour}
              </text>
            ))}
            {heatmap.cells.map((cell) => {
              const value = cellValue(cell, effectiveMetric);
              const opacity = value === 0 ? 0.06 : 0.18 + 0.82 * (max === 0 ? 0 : value / max);
              const isHovered = hovered?.weekday === cell.weekday && hovered?.hour === cell.hour;
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: pointer-only hover on decorative chart cells; the data is exposed via the svg aria-label and the sr-only table.
                <rect
                  key={`${cell.weekday}-${cell.hour}`}
                  x={LEFT + cell.hour * CELL}
                  y={TOP + cell.weekday * CELL}
                  width={CELL - 2}
                  height={CELL - 2}
                  rx={3}
                  fill={FILL}
                  fillOpacity={opacity}
                  stroke={isHovered ? '#ffffff' : 'transparent'}
                  strokeWidth={isHovered ? 1.5 : 0}
                  onMouseEnter={() => setHovered(cell)}
                  data-testid={`heatmap-cell-${cell.weekday}-${cell.hour}`}
                />
              );
            })}
          </svg>
        </div>
      )}

      <div className="mt-3 flex items-center gap-2 text-xs text-white/40" aria-hidden="true">
        <span>Less</span>
        {[0.18, 0.4, 0.6, 0.8, 1].map((o) => (
          <span
            key={o}
            className="inline-block h-3 w-3 rounded-sm"
            style={{ backgroundColor: FILL, opacity: o }}
          />
        ))}
        <span>More</span>
      </div>

      <VisuallyHidden>
        <table>
          <caption>Stream activity by weekday (JST): totals and busiest hour</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Streams</th>
              {hasMinutes && <th scope="col">Live-minutes</th>}
              <th scope="col">Busiest hour</th>
            </tr>
          </thead>
          <tbody>
            {perDay.map((d) => (
              <tr key={d.label}>
                <th scope="row">{d.label}</th>
                <td>{d.totalStreams}</td>
                {hasMinutes && <td>{d.totalMinutes}</td>}
                <td>
                  {d.busiest && d.busiest.streamCount > 0 ? `${pad2(d.busiest.hour)}:00` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </VisuallyHidden>
    </figure>
  );
}
