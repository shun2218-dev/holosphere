import type { ReactNode } from 'react';

import { Icon, type IconName } from '@/components/ui/Icon';
import { buildSparkline } from '@/domain/sparkline';
import type { DevotionDirection, DevotionTrend } from '@/domain/talent/devotion';
import type { GrowthPoint } from '@/domain/talent/growth';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

/**
 * "Devotion Index" (愛され度, #112) meter — a **pure Server Component** that renders a
 * talent's (or a single upload's) engagement *density* as two deliberately distinct
 * textures, plus an optional historical sparkline. Zero client JS: the textures are CSS
 * gradients + static inline SVG, identical on mobile and desktop (no heavy chart).
 *
 *   - **Warmth** (`likes / views`) → a **soft glow**, a warm radial bloom whose intensity
 *     scales gently with the ratio. "How readily a view becomes a 💜."
 *   - **Conversation** (`comments / views`) → a **buzz**, a vibrant scatter of electric
 *     sparks. "How readily a view becomes a comment."
 *
 * Truthful-by-construction guardrails:
 *   - **NULL-safe (spec §3.1).** A `null` ratio is a *hidden* count: the tile shows an
 *     "hidden" note, never a fabricated `0%`. A real `0` is a real value and renders as
 *     `0%`. Both ratios null → the encouraging empty state.
 *   - **No-shaming (UI_SPEC principle 1).** The numbers are the talent's **own** density,
 *     never ranked against anyone; the texture intensity is a decorative display scale
 *     (clamped to a fixed reference), not a competitive gauge.
 *   - **Gaps over zeros (R6).** A `null` reading in the trend breaks the line.
 *   - **Provenance.** "across N uploads" + a "data as of …" line; no live-counter copy.
 *
 * Granularity-agnostic: the talent page renders it once for the per-talent aggregate
 * (`variant="full"`, with the trend + provenance) and once for the most-loved upload
 * (`variant="compact"`, with a caption), so both the per-talent and per-video surfaces
 * render from the same component.
 */
export type DevotionLabels = Dictionary['devotion'];

export interface DevotionMeterProps {
  /** Aggregate `likes / views`; `null` when the count is hidden everywhere (omits warmth). */
  warmth: number | null;
  /** Aggregate `comments / views`; `null` when hidden everywhere (omits conversation). */
  conversation: number | null;
  /** Videos that fed the warmth ratio (provenance). */
  warmthSampleSize?: number;
  /** Videos that fed the conversation ratio (provenance). */
  conversationSampleSize?: number;
  /** Eligible upload pool (view-counted), shown as "across N uploads". */
  videoCount?: number;
  /** Optional history trend (the `full` variant's sparkline); absent for a single upload. */
  trend?: DevotionTrend | null;
  /** ISO compute time, surfaced as "data as of …" (the `full` variant). */
  computedAt?: string | null;
  /** `full` = per-talent (trend + provenance); `compact` = per-video (caption, denser). */
  variant?: 'full' | 'compact';
  /** Optional caption above the meters (e.g. the featured upload title / link). */
  caption?: ReactNode;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: DevotionLabels;
  /** Active locale — drives `Intl` number formatting. */
  locale?: Locale;
  className?: string;
}

const DEFAULT_LABELS: DevotionLabels = {
  empty:
    'Devotion appears here once like & comment counts roll in over the next sweeps — likes and comments are love, not just views.',
  warmthLabel: 'Warmth',
  warmthCaption: 'likes per view',
  warmthHidden: 'Likes hidden on these uploads',
  conversationLabel: 'Conversation',
  conversationCaption: 'comments per view',
  conversationHidden: 'Comments off on these uploads',
  across: 'across {count} uploads',
  trendLabel: 'Recent trend',
  trendUp: 'warming',
  trendDown: 'cooling',
  trendFlat: 'steady',
  trendAria: 'Devotion trend over recent sweeps: {direction}',
  dataAsOf: 'Data as of {date}',
  footnote: 'Engagement density — your own likes & comments per view, never ranked against anyone.',
};

/** Warmth glow accent (rose-400). */
const WARMTH_RGB = '251, 113, 133';
/** Conversation buzz accent (cyan-400). */
const CONVERSATION_HEX = '#22d3ee';

/**
 * Reference ratios at which a texture reaches full intensity — a **display scale only**,
 * never a target or a peer comparison. Likes are typically a low-single-digit % of views
 * and comments a fraction of that, so these keep the glow/buzz legible across the roster.
 */
const WARMTH_FULL = 0.08;
const CONVERSATION_FULL = 0.015;

/**
 * Deterministic spark positions for the buzz texture; no RNG → stable SSR.
 * `x`/`y` are percentages of the tile (so the scatter fills any tile size), and `d`
 * is the dot diameter in px — rendered as absolutely-positioned round divs so the
 * dots stay **perfectly circular** regardless of the tile's aspect ratio (a stretched
 * SVG would squash them into ellipses).
 */
const SPARKS: ReadonlyArray<{ x: number; y: number; d: number }> = [
  { x: 12, y: 68, d: 10 },
  { x: 22, y: 32, d: 15 },
  { x: 30, y: 77, d: 11 },
  { x: 39, y: 45, d: 17 },
  { x: 47, y: 20, d: 9 },
  { x: 50, y: 73, d: 14 },
  { x: 58, y: 50, d: 18 },
  { x: 66, y: 27, d: 11 },
  { x: 69, y: 77, d: 14 },
  { x: 77, y: 57, d: 16 },
  { x: 85, y: 34, d: 12 },
  { x: 90, y: 75, d: 13 },
];

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

/** Clamp to [0, 1]. */
function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

/** Format a ratio as a percentage in the active locale (e.g. `0.045` → "4.5%"). */
function formatPercent(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

/** Icon for a trend direction (decorative; the adjacent word carries the meaning). */
const DIRECTION_ICON: Record<DevotionDirection, IconName> = {
  up: 'caret-up',
  down: 'caret-down',
  flat: 'dash',
};

/** Warmth tile — a soft radial glow (CSS gradient) over the real percentage. */
function WarmthTile({
  value,
  sampleSize,
  labels,
  locale,
}: {
  value: number | null;
  sampleSize: number;
  labels: DevotionLabels;
  locale: Locale;
}) {
  const intensity = value === null ? 0 : clamp01(value / WARMTH_FULL);
  // Soft bloom: a warm radial gradient whose alpha scales with intensity (min floor so a
  // tiny-but-present value still reads). At most 0.4, so the text on it stays readable. Pure CSS — no SVG filter, no client JS.
  const glow = `radial-gradient(120% 90% at 30% 35%, rgba(${WARMTH_RGB}, ${(
    0.12 + intensity * 0.28
  ).toFixed(3)}) 0%, rgba(${WARMTH_RGB}, 0) 70%)`;

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] p-4"
      data-testid="devotion-warmth"
    >
      <div aria-hidden="true" className="absolute inset-0" style={{ background: glow }} />
      <div className="relative flex flex-col gap-0.5">
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-rose-100">
          <Icon name="heart" />
          {labels.warmthLabel}
        </span>
        {value === null ? (
          <span className="mt-1 text-sm text-muted" data-testid="devotion-warmth-hidden">
            {labels.warmthHidden}
          </span>
        ) : (
          <>
            <span className="text-3xl font-bold tabular-nums text-rose-100">
              {formatPercent(value, locale)}
            </span>
            <span className="text-xs text-muted">
              {labels.warmthCaption}
              {sampleSize > 0 ? ` · ${fill(labels.across, { count: sampleSize })}` : ''}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/** Conversation tile — a vibrant "buzz" of static SVG sparks over the real percentage. */
function ConversationTile({
  value,
  sampleSize,
  labels,
  locale,
}: {
  value: number | null;
  sampleSize: number;
  labels: DevotionLabels;
  locale: Locale;
}) {
  const intensity = value === null ? 0 : clamp01(value / CONVERSATION_FULL);
  // More of the scatter lights up as the ratio rises; the rest stays faint so the texture
  // is always legibly "buzzy" but the lit density carries the signal.
  const litCount = value === null ? 0 : Math.round(intensity * SPARKS.length);

  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] p-4"
      data-testid="devotion-conversation"
    >
      {value !== null && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {SPARKS.map((s, i) => (
            <span
              key={`${s.x}-${s.y}`}
              className="absolute rounded-full"
              style={{
                left: `${s.x}%`,
                top: `${s.y}%`,
                width: `${s.d}px`,
                height: `${s.d}px`,
                transform: 'translate(-50%, -50%)',
                backgroundColor: CONVERSATION_HEX,
                opacity: i < litCount ? 0.3 : 0.12,
              }}
            />
          ))}
        </div>
      )}
      <div className="relative flex flex-col gap-0.5">
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-cyan-100">
          <Icon name="chat" />
          {labels.conversationLabel}
        </span>
        {value === null ? (
          <span className="mt-1 text-sm text-muted" data-testid="devotion-conversation-hidden">
            {labels.conversationHidden}
          </span>
        ) : (
          <>
            <span className="text-3xl font-bold tabular-nums text-cyan-100">
              {formatPercent(value, locale)}
            </span>
            <span className="text-xs text-muted">
              {labels.conversationCaption}
              {sampleSize > 0 ? ` · ${fill(labels.across, { count: sampleSize })}` : ''}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/** Adapt the trend densities to the sparkline builder's `GrowthPoint` input (plots `views`). */
function trendToPoints(values: (number | null)[]): GrowthPoint[] {
  return values.map((density, i) => ({
    date: String(i),
    views: density,
    likes: null,
    comments: null,
    viewVelocity: null,
  }));
}

/** The devotion-density trend sparkline (zero-JS) + a direction word. */
function TrendSparkline({ trend, labels }: { trend: DevotionTrend; labels: DevotionLabels }) {
  const geo = buildSparkline(trendToPoints(trend.values), { width: 240, height: 48 });
  if (!geo.hasLine) return null; // < 2 known points — nothing honest to draw

  const directionWord =
    trend.direction === 'up'
      ? labels.trendUp
      : trend.direction === 'down'
        ? labels.trendDown
        : labels.trendFlat;
  const ariaLabel = fill(labels.trendAria, { direction: directionWord });

  return (
    <div className="mt-4" data-testid="devotion-trend">
      <div className="mb-1 flex items-center justify-between text-xs text-muted">
        <span>{labels.trendLabel}</span>
        {trend.direction && (
          <span className="flex items-center gap-1 font-medium text-fuchsia-200">
            <Icon name={DIRECTION_ICON[trend.direction]} />
            {directionWord}
          </span>
        )}
      </div>
      {/* The line/area fill the full width (a sparkline is meant to stretch), but the
          endpoint marker is an absolutely-positioned round div so it stays a true circle
          instead of being squashed into an ellipse by the horizontal stretch. */}
      <div className="relative h-12 w-full">
        <svg
          role="img"
          aria-label={ariaLabel}
          viewBox={`0 0 ${geo.width} ${geo.height}`}
          preserveAspectRatio="none"
          className="block h-full w-full"
          data-testid="devotion-trend-svg"
        >
          {geo.areas.map((d) => (
            <path key={`a-${d}`} d={d} fill="rgba(232, 121, 249, 0.18)" stroke="none" />
          ))}
          {geo.lines.map((d) => (
            <path
              key={`l-${d}`}
              d={d}
              fill="none"
              stroke="#e879f9"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {geo.endPoint && (
          <span
            aria-hidden="true"
            className="absolute h-2 w-2 rounded-full bg-[#e879f9] ring-2 ring-page"
            style={{
              left: `${(geo.endPoint.x / geo.width) * 100}%`,
              top: `${(geo.endPoint.y / geo.height) * 100}%`,
              transform: 'translate(-50%, -50%)',
            }}
          />
        )}
      </div>
    </div>
  );
}

export function DevotionMeter({
  warmth,
  conversation,
  warmthSampleSize = 0,
  conversationSampleSize = 0,
  videoCount = 0,
  trend,
  computedAt,
  variant = 'full',
  caption,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: DevotionMeterProps) {
  // Both counts hidden / absent → nothing honest to meter; encouraging empty state.
  if (warmth === null && conversation === null) {
    return (
      <div className={className} data-testid="devotion-meter">
        <p className="py-8 text-center text-sm text-muted" data-testid="devotion-empty">
          {labels.empty}
        </p>
      </div>
    );
  }

  const asOf =
    variant === 'full' && computedAt != null
      ? fill(labels.dataAsOf, { date: formatDate(computedAt, locale) })
      : null;

  return (
    <div className={cn('flex flex-col', className)} data-testid="devotion-meter">
      {caption != null && <div className="mb-3">{caption}</div>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <WarmthTile value={warmth} sampleSize={warmthSampleSize} labels={labels} locale={locale} />
        <ConversationTile
          value={conversation}
          sampleSize={conversationSampleSize}
          labels={labels}
          locale={locale}
        />
      </div>

      {variant === 'full' && trend && <TrendSparkline trend={trend} labels={labels} />}

      {variant === 'full' && (
        <div className="mt-4 flex flex-col gap-1 text-xs text-muted">
          <p data-testid="devotion-footnote">{labels.footnote}</p>
          {videoCount > 0 && <p>{fill(labels.across, { count: videoCount })}</p>}
          {asOf && <p data-testid="devotion-as-of">{asOf}</p>}
        </div>
      )}
    </div>
  );
}
