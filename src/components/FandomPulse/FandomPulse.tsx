import { Icon } from '@/components/ui/Icon';
import type { FandomPulsePoint } from '@/domain/analytics';
import type { GrowthPoint } from '@/domain/growth';
import { buildSparkline } from '@/domain/sparkline';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

/**
 * "Fandom Pulse" roster heartbeat (#113) — a single ambient line of the whole roster's
 * collective view velocity over recent sweeps (the curated `fandom_pulse` snapshot). A
 * **pure Server Component** that renders the prebuilt {@link buildSparkline} geometry as
 * inline SVG, so it ships **zero client JS** and is identical on mobile and desktop — the
 * "mobile gets zero-JS SVG" acceptance criterion, met by giving everyone the same light line
 * (no heavy client chart, per the epic's out-of-scope).
 *
 * Truthful by construction:
 *   - **An aggregate of velocities, bounded by a window** — the points are the roster's
 *     summed per-day view velocity per sweep, never the raw history (the #113 rule).
 *   - **No "realtime" framing.** The copy is "fandom activity — updated twice daily" and a
 *     "data as of …" line carries provenance — it reflects the twice-daily sweep, never a
 *     ticking live figure.
 *   - **No absolute leaderboard.** The line is unlabelled on the y-axis (the *shape* of the
 *     collective rhythm is the signal), so it never invites cross-talent comparison
 *     (no-shaming, UI_SPEC principle 1).
 */
export type FandomPulseLabels = Dictionary['fandomPulse'];

export interface FandomPulseProps {
  /** Prebuilt, ascending-by-time heartbeat points from `getFandomPulse`, built on the server. */
  points: FandomPulsePoint[];
  /** ISO compute time of the snapshot, surfaced as "data as of …". */
  computedAt?: string | null;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: FandomPulseLabels;
  /** Active locale — drives `Intl` date formatting. */
  locale?: Locale;
  className?: string;
}

const DEFAULT_LABELS: FandomPulseLabels = {
  empty:
    'The heartbeat appears here as fresh view counts roll in across the roster over the next sweeps.',
  caption: 'Fandom activity — updated twice daily',
  seriesAria: 'Roster-wide fandom activity over recent metrics sweeps',
  dataAsOf: 'Data as of {date}',
};

const ACCENT = '#e879f9'; // fuchsia-400 — the brand accent
const GRADIENT_ID = 'fandom-pulse-fill';
// Wide, short hero viewBox; `preserveAspectRatio="none"` + `w-full` stretches it to the card.
const PULSE_W = 720;
const PULSE_H = 160;

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

/** Adapt the heartbeat points to the shared sparkline builder's `GrowthPoint` input. */
function pointsToGrowth(points: FandomPulsePoint[]): GrowthPoint[] {
  return points.map((p) => ({
    date: p.capturedAt,
    views: p.viewsPerDay,
    likes: null,
    comments: null,
    viewVelocity: null,
  }));
}

export function FandomPulse({
  points,
  computedAt,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: FandomPulseProps) {
  const geo = buildSparkline(pointsToGrowth(points), { width: PULSE_W, height: PULSE_H });

  // Fewer than two plottable sweeps → the encouraging empty state, never a degenerate line.
  if (!geo.hasLine) {
    return (
      <figure className={className} data-testid="fandom-pulse">
        <div
          className="flex items-center gap-3 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-8"
          data-testid="fandom-pulse-empty"
        >
          <Icon name="heart-pulse" className="h-6 w-6 shrink-0 opacity-70" />
          <p className="text-sm text-white/55">{labels.empty}</p>
        </div>
      </figure>
    );
  }

  const asOf =
    computedAt != null ? fill(labels.dataAsOf, { date: formatDate(computedAt, locale) }) : null;

  return (
    <figure className={className} data-testid="fandom-pulse">
      <svg
        role="img"
        aria-label={labels.seriesAria}
        viewBox={`0 0 ${geo.width} ${geo.height}`}
        preserveAspectRatio="none"
        className="block h-32 w-full sm:h-40"
        data-testid="fandom-pulse-svg"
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
        {geo.endPoint && (
          <circle cx={geo.endPoint.x} cy={geo.endPoint.y} r={3.5} fill={ACCENT} stroke="#0b0b14" />
        )}
      </svg>

      <figcaption className="mt-3 flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-white/85" data-testid="fandom-pulse-caption">
          {labels.caption}
        </span>
        {asOf && (
          <span className="text-xs text-white/40" data-testid="fandom-pulse-as-of">
            {asOf}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
