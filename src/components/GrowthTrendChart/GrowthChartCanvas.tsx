'use client';

import { useMemo, useState } from 'react';
import {
  Brush,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import type { GrowthPoint, GrowthSeries } from '@/domain/talent/growth';
import type { Locale } from '@/i18n/config';

import type { GrowthChartLabels } from './labels';
import { DEFAULT_GROWTH_LABELS } from './labels';

/**
 * The Recharts canvas (UI_SPEC §3.6) — the *only* sanctioned chart-library surface
 * (§4.1). It is **never imported statically** on a page: the {@link GrowthChartLoader}
 * pulls it in via `next/dynamic({ ssr: false })` and only on the desktop viewport, so
 * Recharts' JS is code-split and never reaches Persona A's mobile path (R2 / bundle
 * guardrail). It receives a fully pre-aggregated, serializable {@link GrowthSeries}
 * (built on the server by `buildGrowthSeries`) and owns only interaction state — the
 * cumulative/velocity mode and which series are plotted.
 *
 * No-shaming guardrail (principle 1): every line is the talent's **own** history;
 * nothing here compares talents. Null-safety (R6): hidden counts arrive as `null`,
 * `connectNulls={false}` breaks the line over gaps, and the tooltip/table render "—",
 * never a fabricated 0.
 *
 * a11y: the Recharts SVG is decorative (`aria-hidden`); the accessible source of truth
 * is the `sr-only` data table, and the mode/series controls are real, labelled buttons.
 */
type ChartMode = 'cumulative' | 'velocity';
type SeriesKey = 'views' | 'likes' | 'comments';

export interface GrowthChartCanvasProps {
  series: GrowthSeries;
  labels?: GrowthChartLabels;
  locale?: Locale;
}

/** Brand-aligned hue per series, legible on the dark surface. */
const SERIES_COLOR: Record<SeriesKey, string> = {
  views: '#38bdf8', // sky-400
  likes: '#e879f9', // fuchsia-400 — kept apart from the sky/cyan series
  comments: '#fbbf24', // amber-400
};
const VELOCITY_COLOR = '#34d399'; // emerald-400
const SERIES_ORDER: SeriesKey[] = ['views', 'likes', 'comments'];

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

/** One series entry as Recharts injects it into the tooltip. */
interface TooltipEntry {
  dataKey?: string | number;
  name?: string;
  value?: number | string | null;
  color?: string;
}

/**
 * Custom tooltip — typed loosely so it sidesteps Recharts' strict `formatter`
 * generics, and renders hidden counts as "—" (never 0). Recharts clones this element
 * and injects `active`/`label`/`payload`; the formatting callbacks are passed by us.
 */
function ChartTooltip(props: {
  active?: boolean;
  label?: string | number;
  payload?: TooltipEntry[];
  formatDate: (iso: string) => string;
  formatValue: (key: string, value: number | null) => string;
}) {
  const { active, label, payload, formatDate, formatValue } = props;
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-white/15 bg-[#13131f] px-3 py-2 text-xs text-white shadow-lg">
      <p className="mb-1 font-medium text-muted">{formatDate(String(label))}</p>
      <ul className="space-y-0.5">
        {payload.map((entry) => (
          <li key={String(entry.dataKey)} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: entry.color }}
            />
            <span className="text-muted">{entry.name}</span>
            <span className="ml-auto font-medium tabular-nums">
              {formatValue(
                String(entry.dataKey),
                typeof entry.value === 'number' ? entry.value : null,
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GrowthChartCanvas({
  series,
  labels = DEFAULT_GROWTH_LABELS,
  locale = 'en',
}: GrowthChartCanvasProps) {
  const [mode, setMode] = useState<ChartMode>('cumulative');
  const [hidden, setHidden] = useState<Set<SeriesKey>>(() => new Set());

  const points = series.points;

  const { compact, full, decimal, dateFmt } = useMemo(() => {
    const compactFmt = new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    const fullFmt = new Intl.NumberFormat(locale);
    const decimalFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    const dFmt = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC', // dates are UTC day buckets — format them in UTC, no drift
    });
    return {
      compact: (n: number) => compactFmt.format(n),
      full: (n: number) => fullFmt.format(n),
      decimal: (n: number) => decimalFmt.format(n),
      dateFmt: (iso: string) => dFmt.format(new Date(`${iso}T00:00:00Z`)),
    };
  }, [locale]);

  const seriesLabel: Record<SeriesKey, string> = {
    views: labels.seriesViews,
    likes: labels.seriesLikes,
    comments: labels.seriesComments,
  };

  const toggleSeries = (key: SeriesKey) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const visibleSeries = SERIES_ORDER.filter((k) => !hidden.has(k));
  const showEngagementAxis =
    mode === 'cumulative' &&
    (visibleSeries.includes('likes') || visibleSeries.includes('comments'));

  const tooltipValue = (key: SeriesKey | 'viewVelocity', value: number | null): string => {
    if (value == null) return '—';
    return key === 'viewVelocity' ? `${decimal(value)} ${labels.velocityUnit}` : full(value);
  };
  // The sr-only table's velocity column header already carries the unit, so its cells
  // render the bare number (avoids a screen reader announcing "views/day" twice).
  const velocityCell = (value: number | null): string => (value == null ? '—' : decimal(value));

  return (
    <div data-testid="growth-chart-canvas">
      {/* Controls — real buttons, outside the decorative chart. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-full border border-white/10 p-0.5"
          role="group"
          aria-label={labels.modeGroup}
        >
          {(['cumulative', 'velocity'] as ChartMode[]).map((m) => (
            <button
              key={m}
              type="button"
              data-testid={`growth-mode-${m}`}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-control px-3 py-1 text-xs font-medium transition ${
                mode === m ? 'bg-white/15 text-white' : 'text-muted hover:text-white'
              }`}
            >
              {m === 'cumulative' ? labels.modeCumulative : labels.modeVelocity}
            </button>
          ))}
        </div>

        {mode === 'cumulative' && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={labels.seriesGroup}>
            {SERIES_ORDER.map((key) => {
              const on = !hidden.has(key);
              return (
                <button
                  key={key}
                  type="button"
                  data-testid={`growth-series-${key}`}
                  aria-pressed={on}
                  onClick={() => toggleSeries(key)}
                  className={`inline-flex items-center gap-1.5 rounded-control px-2.5 py-1 text-xs font-medium transition ${
                    on ? 'bg-white/10 text-white' : 'text-muted hover:text-white/70'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: on ? SERIES_COLOR[key] : 'transparent',
                      border: `1px solid ${SERIES_COLOR[key]}`,
                    }}
                  />
                  {seriesLabel[key]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {mode === 'cumulative' && visibleSeries.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted" data-testid="growth-none-selected">
          {labels.noneSelected}
        </p>
      ) : (
        <div aria-hidden="true" style={{ width: '100%', height: 340 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 12, bottom: 8, left: 4 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={dateFmt}
                tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                stroke="rgba(255,255,255,0.12)"
                minTickGap={24}
              />
              {mode === 'cumulative' ? (
                <>
                  <YAxis
                    yAxisId="views"
                    tickFormatter={compact}
                    tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                    stroke="rgba(255,255,255,0.12)"
                    width={48}
                  />
                  {showEngagementAxis && (
                    <YAxis
                      yAxisId="engagement"
                      orientation="right"
                      tickFormatter={compact}
                      tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                      stroke="rgba(255,255,255,0.12)"
                      width={48}
                    />
                  )}
                  {visibleSeries.includes('views') && (
                    <Line
                      yAxisId="views"
                      type="monotone"
                      dataKey="views"
                      name={labels.seriesViews}
                      stroke={SERIES_COLOR.views}
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  )}
                  {visibleSeries.includes('likes') && (
                    <Line
                      yAxisId="engagement"
                      type="monotone"
                      dataKey="likes"
                      name={labels.seriesLikes}
                      stroke={SERIES_COLOR.likes}
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  )}
                  {visibleSeries.includes('comments') && (
                    <Line
                      yAxisId="engagement"
                      type="monotone"
                      dataKey="comments"
                      name={labels.seriesComments}
                      stroke={SERIES_COLOR.comments}
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  )}
                </>
              ) : (
                <>
                  <YAxis
                    tickFormatter={compact}
                    tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                    stroke="rgba(255,255,255,0.12)"
                    width={48}
                  />
                  <Line
                    type="monotone"
                    dataKey="viewVelocity"
                    name={labels.modeVelocity}
                    stroke={VELOCITY_COLOR}
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </>
              )}
              <Tooltip
                isAnimationActive={false}
                cursor={{ stroke: 'rgba(255,255,255,0.2)' }}
                content={
                  <ChartTooltip
                    formatDate={dateFmt}
                    formatValue={(key, value) =>
                      tooltipValue(key as SeriesKey | 'viewVelocity', value)
                    }
                  />
                }
              />
              {mode === 'cumulative' && points.length > 8 && (
                <Brush
                  dataKey="date"
                  height={22}
                  travellerWidth={8}
                  stroke="rgba(255,255,255,0.25)"
                  fill="rgba(255,255,255,0.03)"
                  tickFormatter={dateFmt}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Velocity caption — explain the averaging window honestly. */}
      {mode === 'velocity' && (
        <p className="mt-2 text-xs text-muted" data-testid="growth-velocity-note">
          {fill(labels.velocityNote, { days: series.velocityWindowDays })}
        </p>
      )}

      {/* Accessible source of truth: the full series as a table. */}
      <VisuallyHidden>
        <table>
          <caption>{labels.tableCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{labels.colDate}</th>
              <th scope="col">{labels.seriesViews}</th>
              <th scope="col">{labels.seriesLikes}</th>
              <th scope="col">{labels.seriesComments}</th>
              <th scope="col">{labels.velocityUnit}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p: GrowthPoint) => (
              <tr key={p.date}>
                <th scope="row">{dateFmt(p.date)}</th>
                <td>{tooltipValue('views', p.views)}</td>
                <td>{tooltipValue('likes', p.likes)}</td>
                <td>{tooltipValue('comments', p.comments)}</td>
                <td>{velocityCell(p.viewVelocity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </VisuallyHidden>

      {/* Headline + provenance. */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
        {series.viewsGained != null && series.spanDays > 0 && (
          <p data-testid="growth-summary">
            {fill(labels.summary, {
              gained: compact(series.viewsGained),
              videos: full(series.videoCount),
              days: series.spanDays,
            })}
          </p>
        )}
        {series.latestCapturedAt && (
          <p data-testid="growth-as-of">
            {fill(labels.dataAsOf, {
              date: new Intl.DateTimeFormat(locale, {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              }).format(new Date(series.latestCapturedAt)),
            })}
          </p>
        )}
      </div>
    </div>
  );
}

export default GrowthChartCanvas;
