import { Icon } from '@/components/ui/Icon';
import type { GrowthPoint } from '@/domain/growth';
import { buildSparkline } from '@/domain/sparkline';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

/**
 * "Now Rising" board (#111) — a ranked list of the streams gaining views fastest
 * **relative to each talent's own recent pace** (the curated `now_rising` snapshot). A
 * **pure Server Component** that renders the prebuilt rows as a list + a zero-JS inline
 * SVG sparkline (`src/domain/sparkline.ts`), so it ships **zero client JS** and is
 * identical on mobile and desktop (no heavy chart).
 *
 * Truthful-by-construction guardrails:
 *   - **Baseline-relative, no-shaming (UI_SPEC principle 1).** Order reflects each
 *     stream's z-score against its OWN talent's baseline — never raw size — so a smaller
 *     oshi can top the board. The score itself is not shown (it isn't a cross-talent
 *     stat); only the rank, the per-day rate, and the trend are surfaced, with a footnote
 *     stating the basis explicitly.
 *   - **No "live counter" copy.** The rate is framed "rising over the last 24h" and a
 *     "data as of …" line carries provenance — it reflects the twice-daily sweep, not a
 *     ticking realtime figure.
 *   - **Gaps over zeros (R6).** A `null` reading in the sparkline series breaks the line;
 *     the builder never plots it as `0`.
 */
export type NowRisingLabels = Dictionary['nowRising'];

/** One board row — a `now_rising` entry enriched with its talent's display fields. */
export interface NowRisingRow {
  /** 1-based rank (the entries are pre-sorted by the builder). */
  rank: number;
  videoId: string;
  talentId: string;
  /** Locale-resolved talent display name. */
  talentName: string;
  /** Talent brand/oshi-mark color (hex), for the leading dot. */
  talentColor: string;
  title: string;
  /** Views gained per day between the two most recent samples. */
  viewsPerDay: number;
  /** Bounded recent view-count series; a `null` reading renders as a gap. */
  spark: (number | null)[];
}

export interface NowRisingProps {
  /** Prebuilt, ranked rows from `getNowRising` + roster join, computed on the server. */
  rows: NowRisingRow[];
  /** ISO compute time of the snapshot, surfaced as "data as of …". */
  computedAt?: string | null;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: NowRisingLabels;
  /** Active locale — drives `Intl` number/date formatting. */
  locale?: Locale;
  className?: string;
}

const DEFAULT_LABELS: NowRisingLabels = {
  empty:
    "Nothing's taking off just yet — momentum appears here as fresh view counts roll in over the next sweeps.",
  listAria: "Streams rising fastest relative to each talent's own recent pace",
  rising: 'rising over the last 24h',
  viewsPerDay: '{count} views/day',
  rank: '#{rank}',
  sparklineAria: 'Recent view trend for {title}',
  footnote:
    "Ranked by how much each stream is accelerating versus its own talent's recent pace — so any oshi can rise, not just the biggest.",
  dataAsOf: 'Data as of {date}',
};

const ACCENT = '#e879f9'; // fuchsia-400, the brand accent
const GRADIENT_ID = 'now-rising-spark-fill';
const SPARK_W = 96;
const SPARK_H = 28;
const YOUTUBE_WATCH = 'https://www.youtube.com/watch?v=';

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
function RowSparkline({ row, ariaLabel }: { row: NowRisingRow; ariaLabel: string }) {
  const geo = buildSparkline(sparkToPoints(row.spark), { width: SPARK_W, height: SPARK_H });
  if (!geo.hasLine) return null; // < 2 known points — the rate text carries the signal alone

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${geo.width} ${geo.height}`}
      preserveAspectRatio="none"
      className="h-7 w-24 shrink-0"
      data-testid={`now-rising-spark-${row.videoId}`}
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

export function NowRising({
  rows,
  computedAt,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: NowRisingProps) {
  if (rows.length === 0) {
    return (
      <div className={className} data-testid="now-rising">
        <p className="py-8 text-center text-sm text-white/50" data-testid="now-rising-empty">
          {labels.empty}
        </p>
      </div>
    );
  }

  const asOf =
    computedAt != null ? fill(labels.dataAsOf, { date: formatDate(computedAt, locale) }) : null;

  return (
    <div className={className} data-testid="now-rising">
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
            data-testid={`now-rising-row-${row.videoId}`}
          >
            <span
              aria-hidden="true"
              className="flex w-9 shrink-0 items-center justify-center gap-0.5 text-sm font-bold tabular-nums text-fuchsia-300"
            >
              {row.rank <= 3 ? <Icon name="fire" /> : null}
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
              </span>
              <a
                href={`${YOUTUBE_WATCH}${row.videoId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-sm font-semibold text-white/90 hover:text-white hover:underline"
                data-testid={`now-rising-link-${row.videoId}`}
              >
                {row.title}
              </a>
              <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs">
                <span className="font-semibold text-fuchsia-300 tabular-nums">
                  {fill(labels.viewsPerDay, { count: formatCount(row.viewsPerDay, locale) })}
                </span>
                <span className="inline-flex items-center gap-0.5 text-white/45">
                  <Icon name="caret-up" />
                  {labels.rising}
                </span>
              </span>
            </div>

            <RowSparkline row={row} ariaLabel={fill(labels.sparklineAria, { title: row.title })} />
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-col gap-1 text-xs text-white/40">
        <p data-testid="now-rising-footnote">{labels.footnote}</p>
        {asOf && <p data-testid="now-rising-as-of">{asOf}</p>}
      </div>
    </div>
  );
}
