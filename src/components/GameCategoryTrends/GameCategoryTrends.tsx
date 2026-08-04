'use client';

import { useMemo, useRef, useState } from 'react';

import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import {
  bucketCategoryValue,
  bucketTotal,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  type CategoryMetric,
  type CategoryTrends,
  type Granularity,
} from '@/domain/tag/category-trends';

/** The granularities the toggle offers — one prebuilt trend set per entry. */
export type TrendsGranularity = 'week' | 'month' | 'year';

export interface GameCategoryTrendsProps {
  /**
   * Prebuilt trends per offered granularity (`buildCategoryTrends`), computed on
   * the server — the raw stream rows must never cross into the client payload
   * (at ~70k streams they once bloated the page by tens of MB). Each series is
   * a few hundred buckets at most.
   */
  trendsByGranularity: Record<TrendsGranularity, CategoryTrends>;
  initialGranularity?: TrendsGranularity;
  className?: string;
}

const GRANULARITIES: TrendsGranularity[] = ['week', 'month', 'year'];
const METRICS: CategoryMetric[] = ['streams', 'minutes'];

// SVG geometry. The chart renders at intrinsic size and scales responsively via
// the viewBox; the left/bottom margins hold the y/x axis labels.
const PAD_L = 40;
const PAD_R = 14;
const PAD_T = 10;
const PAD_B = 22;
const PLOT_W = 660;
const PLOT_H = 200;
const VIEW_W = PAD_L + PLOT_W + PAD_R;
const VIEW_H = PAD_T + PLOT_H + PAD_B;
const Y_TICKS = 4;

const chipClass = (active: boolean): string =>
  `rounded-full px-3 py-1 text-sm capitalize transition ${
    active ? 'bg-white text-black' : 'bg-white/10 text-white/70 hover:bg-white/20'
  }`;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function formatMinutes(min: number): string {
  if (min < 60) return `${Math.round(min)}m`;
  const h = min / 60;
  return h >= 100 ? `${Math.round(h)}h` : `${h.toFixed(h < 10 ? 1 : 0)}h`;
}

const formatValue = (v: number, metric: CategoryMetric): string =>
  metric === 'streams' ? `${v}` : formatMinutes(v);

/** Full, year-bearing title for the hover card (the axis only marks years). */
function formatBucketTitle(key: string, granularity: Granularity): string {
  if (granularity === 'week') return `Week of ${key}`;
  return key; // month "2024-03", year "2024"
}

/**
 * Game & Category Trends — a pure-SVG stacked area chart of hololive's stream
 * mix over time. Aggregation is delegated to the deterministic
 * `buildCategoryTrends`; this component owns only the granularity + metric
 * toggles, the hover readout, and the SVG rendering.
 *
 * Each stream is attributed to a single primary category, so the stacked height
 * of a bucket equals its stream count (or live-minutes). One `<path>` per
 * category keeps the DOM small regardless of how many buckets are shown; a
 * single transparent overlay handles hover (no per-point elements). Screen
 * readers get a summary `aria-label` plus a per-category totals table.
 */
export function GameCategoryTrends({
  trendsByGranularity,
  initialGranularity = 'month',
  className,
}: GameCategoryTrendsProps) {
  const [granularity, setGranularity] = useState<TrendsGranularity>(initialGranularity);
  const [metric, setMetric] = useState<CategoryMetric>('streams');
  const [hover, setHover] = useState<{ idx: number; x: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const trends = trendsByGranularity[granularity];
  const { buckets, categories } = trends;
  const n = buckets.length;
  const max = metric === 'streams' ? trends.maxTotalStreams : trends.maxTotalMinutes;

  // x for bucket index i; a lone bucket sits centered (handled by the <2 guard).
  const xAt = (i: number): number => (n <= 1 ? PAD_L + PLOT_W / 2 : PAD_L + (i / (n - 1)) * PLOT_W);
  const yAt = (v: number): number => PAD_T + PLOT_H * (1 - (max === 0 ? 0 : v / max));

  // y-axis gridline descriptors, keyed by fraction (a stable, non-index key).
  const yGrid = Array.from({ length: Y_TICKS + 1 }, (_, i) => {
    const frac = i / Y_TICKS;
    return { frac, value: max * (1 - frac), y: PAD_T + PLOT_H * frac };
  });

  // One stacked band (an SVG polygon) per category: forward along its top edge,
  // then back along the edge below it. Computed bottom-to-top in canonical order
  // so each band sits on the running cumulative height. x/y are inlined (not the
  // render-scope helpers) so the memo's dependency list is exact.
  const bands = useMemo(() => {
    if (n < 2) return [];
    const x = (i: number): number => PAD_L + (i / (n - 1)) * PLOT_W;
    const y = (v: number): number => PAD_T + PLOT_H * (1 - (max === 0 ? 0 : v / max));
    const cumulative = new Array<number>(n).fill(0); // running stack height
    return categories.map((category) => {
      const topEdge: string[] = [];
      const bottomEdge: string[] = [];
      for (let i = 0; i < n; i += 1) {
        const below = cumulative[i];
        cumulative[i] = below + bucketCategoryValue(buckets[i], category, metric);
        topEdge.push(`${x(i).toFixed(1)},${y(cumulative[i]).toFixed(1)}`);
        bottomEdge.push(`${x(i).toFixed(1)},${y(below).toFixed(1)}`);
      }
      bottomEdge.reverse(); // walk the lower edge right-to-left to close the polygon
      return { category, d: `M${[...topEdge, ...bottomEdge].join('L')}Z` };
    });
  }, [buckets, categories, metric, n, max]);

  // One x-axis tick per year boundary, regardless of granularity — keeps the
  // axis legible whether there are 12 buckets or 200.
  const yearTicks = useMemo(() => {
    const ticks: { i: number; year: string }[] = [];
    let lastYear = '';
    buckets.forEach((b, i) => {
      const year = b.key.slice(0, 4);
      if (year !== lastYear) {
        ticks.push({ i, year });
        lastYear = year;
      }
    });
    return ticks;
  }, [buckets]);

  // Per-category totals across the visible range (for the legend + sr-table).
  const totals = useMemo(
    () =>
      categories.map((category) => ({
        category,
        streams: buckets.reduce((s, b) => s + b.counts[category], 0),
        minutes: buckets.reduce((s, b) => s + b.minutes[category], 0),
      })),
    [categories, buckets],
  );

  const peak = useMemo(
    () =>
      buckets.reduce(
        (best, b) => (bucketTotal(b, metric) > bucketTotal(best, metric) ? b : best),
        buckets[0],
      ),
    [buckets, metric],
  );

  const onMove = (event: React.MouseEvent<SVGRectElement>) => {
    if (n < 2) return;
    const plot = event.currentTarget.getBoundingClientRect();
    const ratio = clamp((event.clientX - plot.left) / plot.width, 0, 1);
    const idx = Math.round(ratio * (n - 1));
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const half = 100; // half the hover card width (w-50 = 12.5rem = 200px)
    // Snap the card to the bucket's screen x (not the raw cursor) so it stays
    // centered over the dashed guide line even when the chart is scrolled.
    const bucketX = plot.left + (idx / (n - 1)) * plot.width;
    setHover({ idx, x: clamp(bucketX - cRect.left, half, cRect.width - half) });
  };

  const metricLabel = metric === 'streams' ? 'streams' : 'live-minutes';
  const unit = granularity;
  const ariaLabel =
    n >= 2
      ? `Stacked area chart of stream ${metricLabel} by category per ${unit}. Busiest ${unit}: ${peak.key} with ${formatValue(bucketTotal(peak, metric), metric)}.`
      : `Stacked area chart of stream ${metricLabel} by category. Not enough history to plot a trend.`;

  return (
    <figure className={className} data-testid="category-trends">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="group" aria-label="Bucket granularity">
          {GRANULARITIES.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGranularity(g)}
              aria-pressed={granularity === g}
              data-testid={`trends-granularity-${g}`}
              className={chipClass(granularity === g)}
            >
              {g}
            </button>
          ))}
        </div>
        <div className="flex gap-2" role="group" aria-label="Trend metric">
          {METRICS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMetric(m)}
              aria-pressed={metric === m}
              data-testid={`trends-metric-${m}`}
              className={chipClass(metric === m)}
            >
              {m === 'streams' ? 'Streams' : 'Live-minutes'}
            </button>
          ))}
        </div>
      </div>

      {n < 2 ? (
        <p className="py-8 text-center text-sm text-white/50" data-testid="trends-empty">
          {n === 0
            ? 'No stream activity to display.'
            : `Not enough history yet for a trend — need at least two ${unit}s.`}
        </p>
      ) : (
        <div className="relative" ref={containerRef}>
          <div className="overflow-x-auto">
            <svg
              role="img"
              aria-label={ariaLabel}
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              className="w-full"
              style={{ minWidth: 520 }}
            >
              {/* y gridlines + labels */}
              {yGrid.map((tick) => (
                <g key={tick.frac}>
                  <line
                    x1={PAD_L}
                    y1={tick.y}
                    x2={PAD_L + PLOT_W}
                    y2={tick.y}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth={1}
                  />
                  <text
                    x={PAD_L - 6}
                    y={tick.y + 3}
                    textAnchor="end"
                    fontSize={9}
                    fill="rgba(255,255,255,0.4)"
                  >
                    {formatValue(Math.round(tick.value), metric)}
                  </text>
                </g>
              ))}

              {/* stacked category bands */}
              {bands.map((band) => (
                <path
                  key={band.category}
                  d={band.d}
                  fill={CATEGORY_COLORS[band.category]}
                  fillOpacity={0.82}
                  stroke={CATEGORY_COLORS[band.category]}
                  strokeOpacity={0.25}
                  strokeWidth={0.5}
                />
              ))}

              {/* x-axis year ticks */}
              {yearTicks.map((tick) => (
                <text
                  key={tick.year}
                  x={xAt(tick.i)}
                  y={PAD_T + PLOT_H + 14}
                  textAnchor="middle"
                  fontSize={10}
                  fill="rgba(255,255,255,0.55)"
                >
                  {tick.year}
                </text>
              ))}

              {/* hover guide + per-band markers (only the hovered slice).
                  Inside a role="img" svg, so the descendants are already
                  presentational — no aria-hidden needed. */}
              {hover && (
                <g>
                  <line
                    x1={xAt(hover.idx)}
                    y1={PAD_T}
                    x2={xAt(hover.idx)}
                    y2={PAD_T + PLOT_H}
                    stroke="rgba(255,255,255,0.5)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                  {(() => {
                    let acc = 0;
                    return categories.map((category) => {
                      acc += bucketCategoryValue(buckets[hover.idx], category, metric);
                      return (
                        <circle
                          key={category}
                          cx={xAt(hover.idx)}
                          cy={yAt(acc)}
                          r={2.5}
                          fill="#0b0b14"
                          stroke={CATEGORY_COLORS[category]}
                          strokeWidth={1.5}
                        />
                      );
                    });
                  })()}
                </g>
              )}

              {/* single transparent overlay drives hover — one element, not N */}
              {/* biome-ignore lint/a11y/noStaticElementInteractions: pointer-only hover on a decorative chart overlay; the data is exposed via the svg aria-label and the sr-only table. */}
              <rect
                x={PAD_L}
                y={PAD_T}
                width={PLOT_W}
                height={PLOT_H}
                fill="transparent"
                onMouseMove={onMove}
                onMouseLeave={() => setHover(null)}
                data-testid="trends-overlay"
              />
            </svg>
          </div>

          {hover && (
            <div
              aria-hidden="true"
              data-testid="trends-tooltip"
              className="pointer-events-none absolute top-0 z-20 w-50 -translate-x-1/2 rounded-lg border border-white/10 bg-[#15151f] px-3 py-2 text-xs shadow-xl"
              style={{ left: hover.x }}
            >
              <div className="mb-1 font-semibold text-white">
                {formatBucketTitle(buckets[hover.idx].key, granularity)}
              </div>
              <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-0.5">
                {categories
                  .map((category) => ({
                    category,
                    value: bucketCategoryValue(buckets[hover.idx], category, metric),
                  }))
                  .filter((row) => row.value > 0)
                  .sort((a, b) => b.value - a.value)
                  .map((row) => (
                    <div key={row.category} className="contents">
                      <span
                        className="h-2 w-2 rounded-sm"
                        style={{ backgroundColor: CATEGORY_COLORS[row.category] }}
                      />
                      <dt className="text-white/60">{CATEGORY_LABELS[row.category]}</dt>
                      <dd className="text-right tabular-nums text-white/90">
                        {formatValue(row.value, metric)}
                      </dd>
                    </div>
                  ))}
                <span className="mt-0.5 h-px" />
                <dt className="mt-0.5 border-t border-white/10 pt-0.5 text-white/50">Total</dt>
                <dd className="mt-0.5 border-t border-white/10 pt-0.5 text-right tabular-nums font-semibold text-white">
                  {formatValue(bucketTotal(buckets[hover.idx], metric), metric)}
                </dd>
              </dl>
            </div>
          )}
        </div>
      )}

      {/* legend */}
      {categories.length > 0 && (
        <ul
          className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-white/70"
          aria-label="Category legend"
        >
          {categories.map((category) => (
            <li key={category} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: CATEGORY_COLORS[category] }}
              />
              {CATEGORY_LABELS[category]}
            </li>
          ))}
        </ul>
      )}

      <VisuallyHidden>
        <table>
          <caption>
            Stream totals by category
            {buckets.length > 0 ? ` from ${buckets[0].key} to ${buckets[n - 1].key}` : ''}
          </caption>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Streams</th>
              <th scope="col">Live-minutes</th>
            </tr>
          </thead>
          <tbody>
            {totals.map((row) => (
              <tr key={row.category}>
                <th scope="row">{CATEGORY_LABELS[row.category]}</th>
                <td>{row.streams}</td>
                <td>{row.minutes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </VisuallyHidden>
    </figure>
  );
}
