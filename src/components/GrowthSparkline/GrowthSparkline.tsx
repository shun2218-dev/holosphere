import { Icon } from '@/components/ui/Icon';
import { buildSparkline } from '@/domain/sparkline';
import type { GrowthSeries } from '@/domain/talent/growth';
import type { Locale } from '@/i18n/config';

import { DEFAULT_GROWTH_LABELS, type GrowthChartLabels } from '../GrowthTrendChart/labels';

/**
 * Glanceable growth sparkline (UI_SPEC §3.3) — Persona A's mobile counterpart to the
 * desktop Recharts chart (§3.6). A **pure Server Component**: it renders the prebuilt
 * {@link buildSparkline} geometry as inline SVG and ships **zero client JS**, which is
 * the whole point — Persona A's phone never pays for chart runtime it can't use, the
 * opposite tradeoff from the desktop island (which `next/dynamic`-loads Recharts only
 * above `lg`). The two are mutually exclusive on the page (`lg:hidden` vs `hidden
 * lg:block`).
 *
 * Truthful by construction:
 *   - **Gaps over zeros (R6).** Hidden counts break the line — the builder never plots
 *     a `null` as `0`. An always-hidden series shows the encouraging empty state rather
 *     than a flat line on the floor.
 *   - **Own history only** (no-shaming, principle 1). The visible text summary is the
 *     accessible source of truth; the SVG is a labelled `role="img"` graphic beside it.
 *   - **Provenance.** `latestCapturedAt` is surfaced as "data as of …".
 *
 * Reuses the `growthChart` dictionary slice (empty state, summary, velocity unit,
 * "data as of") so the mobile and desktop growth views stay copy-consistent.
 */
export interface GrowthSparklineProps {
  /** Pre-aggregated series from `getTalentGrowth`, built on the server. */
  series: GrowthSeries;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: GrowthChartLabels;
  /** Active locale — drives `Intl` number/date formatting. */
  locale?: Locale;
  className?: string;
}

const ACCENT = 'var(--hs-accent)'; // the talent's colour on their page
const GRADIENT_ID = 'growth-sparkline-fill';

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

/** The most recent defined view velocity (points are ascending by date). */
function latestVelocity(series: GrowthSeries): number | null {
  for (let i = series.points.length - 1; i >= 0; i -= 1) {
    const v = series.points[i].viewVelocity;
    if (v != null) return v;
  }
  return null;
}

export function GrowthSparkline({
  series,
  labels = DEFAULT_GROWTH_LABELS,
  locale = 'en',
  className,
}: GrowthSparklineProps) {
  const geo = buildSparkline(series.points);

  // No drawable line (no data yet, or an always-hidden series) → the encouraging
  // empty state, never a degenerate flat line. Mirrors the desktop chart's copy.
  if (!series.hasData || !geo.hasLine) {
    return (
      <figure className={className} data-testid="growth-sparkline">
        <div
          className="flex items-center gap-3 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-5"
          data-testid="growth-sparkline-empty"
        >
          <Icon name="trending-up" size="lg" className="opacity-70" />
          <p className="text-sm text-muted">{labels.empty}</p>
        </div>
      </figure>
    );
  }

  const velocity = latestVelocity(series);
  const summaryText =
    series.viewsGained != null
      ? fill(labels.summary, {
          gained: formatCount(series.viewsGained, locale),
          videos: series.videoCount,
          days: series.spanDays,
        })
      : null;
  const velocityText =
    velocity != null ? `${formatCount(Math.round(velocity), locale)} ${labels.velocityUnit}` : null;
  const asOf =
    series.latestCapturedAt != null
      ? fill(labels.dataAsOf, { date: formatDate(series.latestCapturedAt, locale) })
      : null;

  return (
    <figure className={className} data-testid="growth-sparkline">
      <svg
        role="img"
        aria-label={labels.sparklineAria}
        viewBox={`0 0 ${geo.width} ${geo.height}`}
        preserveAspectRatio="none"
        className="block h-16 w-full"
        data-testid="growth-sparkline-svg"
      >
        <defs>
          <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ACCENT} stopOpacity="0.35" />
            <stop offset="100%" stopColor={ACCENT} stopOpacity="0" />
          </linearGradient>
        </defs>
        {geo.areas.map((d) => (
          <path key={`a-${d}`} d={d} fill={`url(#${GRADIENT_ID})`} stroke="none" />
        ))}
        {geo.lines.map((d) => (
          <path
            key={`l-${d}`}
            d={d}
            fill="none"
            stroke={ACCENT}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {geo.dots.map((dot) => (
          <circle key={`d-${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r={2} fill={ACCENT} />
        ))}
        {geo.endPoint && (
          <circle
            cx={geo.endPoint.x}
            cy={geo.endPoint.y}
            r={3}
            fill={ACCENT}
            stroke="var(--hs-page)"
          />
        )}
      </svg>

      <figcaption className="mt-3 flex flex-col gap-0.5">
        {summaryText && (
          <span
            className="text-sm font-semibold text-white/85"
            data-testid="growth-sparkline-summary"
          >
            {summaryText}
          </span>
        )}
        {velocityText && <span className="text-xs text-muted">{velocityText}</span>}
        {asOf && <span className="text-xs text-muted">{asOf}</span>}
      </figcaption>
    </figure>
  );
}
