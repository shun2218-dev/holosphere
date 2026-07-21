import { Icon } from '@/components/ui/Icon';
import type { GrowthPoint } from '@/domain/growth';
import { buildSparkline } from '@/domain/sparkline';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

/**
 * "The Comeback" board (#123) — a ranked list of *older, dormant* streams that are climbing again
 * (the curated `comebacks` snapshot). A **pure Server Component** that renders the prebuilt rows as
 * a list + a zero-JS inline SVG sparkline (`src/domain/sparkline.ts`), so it ships **zero client
 * JS** and is identical on mobile and desktop (no heavy chart).
 *
 * The design evokes *resurfacing / buried treasure*: a gold accent, a 💎 on the top ranks, and a
 * sparkline whose own data tells the story — flat (the dormant pace) then a sharp climb (the
 * resurgence). It is the counterpart to {@link NowRising}: where Now Rising surfaces *new* risers
 * baseline-relative (no-shaming), this surfaces a *notable resurrection* of something old.
 *
 * Truthful-by-construction guardrails (v1.10.0 honesty gate):
 *   - **"Trending again", never "right now".** The headline is framed "↻ trending again over the
 *     last 24h" with a "data as of …" line — it reflects the twice-daily sweep, not a live counter.
 *   - **A confirmed resurgence, not a blip.** The footnote states the basis explicitly: the rate
 *     jumped well past the video's own dormant pace *and* fresh comments confirmed it — so a tiny
 *     video flapping never appears here.
 *   - **Gaps over zeros (R6).** A `null` reading in the sparkline series breaks the line; the
 *     builder never plots it as `0`.
 */
export type ComebackLabels = Dictionary['comeback'];

/** One board row — a `comebacks` entry enriched with its talent's display fields. */
export interface ComebackRow {
  /** 1-based rank (the entries are pre-sorted by surge ratio). */
  rank: number;
  videoId: string;
  talentId: string;
  /** Locale-resolved talent display name. */
  talentName: string;
  /** Talent brand/oshi-mark color (hex), for the leading dot. */
  talentColor: string;
  title: string;
  /** Current views gained per day (the headline "back at" rate). */
  viewsPerDay: number;
  /** How many times its dormant pace the stream is now moving (drives the "× its usual pace" copy). */
  surgeRatio: number;
  /** Age in days at the latest reading — rendered as a relative "first aired N ago" chip. */
  ageDays: number;
  /** Bounded recent view-count series (flat-then-spike); a `null` reading renders as a gap. */
  spark: (number | null)[];
}

export interface ComebackProps {
  /** Prebuilt, ranked rows from `getComebacks` + roster join, computed on the server. */
  rows: ComebackRow[];
  /** ISO compute time of the snapshot, surfaced as "data as of …". */
  computedAt?: string | null;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: ComebackLabels;
  /** Active locale — drives `Intl` number/date/relative-time formatting. */
  locale?: Locale;
  className?: string;
}

const DEFAULT_LABELS: ComebackLabels = {
  empty:
    'No comebacks just yet — when an older stream starts climbing again, it resurfaces here over the next sweeps.',
  listAria: 'Older streams climbing again, the most dramatic resurgence first',
  trendingAgain: '↻ trending again over the last 24h',
  viewsPerDay: '{count} views/day',
  surge: '{multiple}× its usual pace',
  firstAired: 'first aired {ago}',
  rank: '#{rank}',
  sparklineAria: 'Recent view trend for {title} — long flat, then climbing again',
  footnote:
    'Older streams whose view rate has jumped well past their own dormant pace, confirmed by fresh comments — a genuine resurgence, not a momentary blip.',
  dataAsOf: 'Data as of {date}',
};

const ACCENT = '#fbbf24'; // amber-400 — the "unearthed treasure" gold
const GRADIENT_ID = 'comeback-spark-fill';
const SPARK_W = 96;
const SPARK_H = 28;
const YOUTUBE_WATCH = 'https://www.youtube.com/watch?v=';
const DAYS_PER_YEAR = 365;
const DAYS_PER_MONTH = 30;

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

/** A surge multiple: whole numbers for big surges (`60×`), one decimal for modest ones (`3.4×`). */
function formatMultiple(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: value >= 10 ? 0 : 1,
  }).format(value);
}

function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

/**
 * The video's age as a locale-aware relative phrase ("2 years ago", "8 months ago", "45 days
 * ago"). Picks the coarsest sensible unit so the chip reads as "this is an *old* video", which is
 * the whole point of a comeback.
 */
function formatAge(ageDays: number, locale: Locale): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  if (ageDays >= DAYS_PER_YEAR) return rtf.format(-Math.round(ageDays / DAYS_PER_YEAR), 'year');
  if (ageDays >= DAYS_PER_MONTH) return rtf.format(-Math.round(ageDays / DAYS_PER_MONTH), 'month');
  return rtf.format(-Math.max(1, Math.round(ageDays)), 'day');
}

/** Adapt the bounded view-count series to the sparkline builder's `GrowthPoint` input. */
function sparkToPoints(spark: (number | null)[]): GrowthPoint[] {
  return spark.map((views, i) => ({
    date: String(i),
    views,
    likes: null,
    comments: null,
    viewVelocity: null,
  }));
}

/** A single stream's inline trend sparkline (zero-JS, reuses the shared geometry builder). */
function RowSparkline({ row, ariaLabel }: { row: ComebackRow; ariaLabel: string }) {
  const geo = buildSparkline(sparkToPoints(row.spark), { width: SPARK_W, height: SPARK_H });
  if (!geo.hasLine) return null; // < 2 known points — the rate text carries the signal alone

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${geo.width} ${geo.height}`}
      preserveAspectRatio="none"
      className="h-7 w-24 shrink-0"
      data-testid={`comeback-spark-${row.videoId}`}
    >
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
        <circle cx={geo.endPoint.x} cy={geo.endPoint.y} r={3} fill={ACCENT} stroke="#0b0b14" />
      )}
    </svg>
  );
}

export function Comeback({
  rows,
  computedAt,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: ComebackProps) {
  if (rows.length === 0) {
    return (
      <div className={className} data-testid="comeback">
        <p className="py-8 text-center text-sm text-white/50" data-testid="comeback-empty">
          {labels.empty}
        </p>
      </div>
    );
  }

  const asOf =
    computedAt != null ? fill(labels.dataAsOf, { date: formatDate(computedAt, locale) }) : null;

  return (
    <div className={className} data-testid="comeback">
      {/* One shared gradient def, referenced by every row's sparkline (avoids duplicate ids). */}
      <svg width="0" height="0" aria-hidden="true" className="absolute">
        <defs>
          <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ACCENT} stopOpacity="0.35" />
            <stop offset="100%" stopColor={ACCENT} stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>

      <ol className="flex flex-col divide-y divide-white/5" aria-label={labels.listAria}>
        {rows.map((row) => (
          <li
            key={row.videoId}
            className="flex items-center gap-3 py-3 sm:gap-4"
            data-testid={`comeback-row-${row.videoId}`}
          >
            <span
              aria-hidden="true"
              className="flex w-9 shrink-0 items-center justify-center gap-0.5 text-sm font-bold tabular-nums text-amber-300"
            >
              {row.rank <= 3 ? <Icon name="gem" /> : null}
              {fill(labels.rank, { rank: row.rank })}
            </span>

            <div className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-xs text-white/55">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: row.talentColor }}
                />
                <span className="truncate">{row.talentName}</span>
                <span aria-hidden="true" className="text-white/30">
                  ·
                </span>
                <span className="shrink-0 text-white/40">
                  {fill(labels.firstAired, { ago: formatAge(row.ageDays, locale) })}
                </span>
              </span>
              <a
                href={`${YOUTUBE_WATCH}${row.videoId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-sm font-semibold text-white/90 hover:text-white hover:underline"
                data-testid={`comeback-link-${row.videoId}`}
              >
                {row.title}
              </a>
              <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs">
                <span className="font-semibold text-amber-300 tabular-nums">
                  {fill(labels.viewsPerDay, { count: formatCount(row.viewsPerDay, locale) })}
                </span>
                <span className="font-medium text-amber-200/70 tabular-nums">
                  {fill(labels.surge, { multiple: formatMultiple(row.surgeRatio, locale) })}
                </span>
                <span className="text-white/45">{labels.trendingAgain}</span>
              </span>
            </div>

            <RowSparkline row={row} ariaLabel={fill(labels.sparklineAria, { title: row.title })} />
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-col gap-1 text-xs text-white/40">
        <p data-testid="comeback-footnote">{labels.footnote}</p>
        {asOf && <p data-testid="comeback-as-of">{asOf}</p>}
      </div>
    </div>
  );
}
