import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

/**
 * "Crystal Ball" board (#124) — per-video countdowns to the next round-number view milestone
 * ("Road to 1M"). A **pure Server Component** that renders each prediction as a radial **progress
 * ring** filling toward the target plus a *forward-looking* "T‑minus" ETA caption, so it ships
 * **zero client JS** and is identical on mobile and desktop (no heavy chart).
 *
 * It is deliberately the visual *opposite* of the backward-looking boards: where {@link Comeback}
 * and `NowRising` look at where a stream *has been* (a sparkline of past readings, warm amber/gold),
 * Crystal Ball looks at where it is *going* — a cool violet "oracle" palette, a 🔮 motif, and a ring
 * that fills toward a goal rather than a line tracing history.
 *
 * Truthful-by-construction guardrails (v1.10.0 honesty gate — the highest priority here):
 *   - **A range, never an exact date.** The ETA is always rendered as a band ("T‑minus ≈ 7–10
 *     days"), computed upstream from the trend's confidence interval. There is no single predicted
 *     day anywhere in this component.
 *   - **An estimate, framed as one.** The "≈" prefix, the coarsening to weeks/months for longer
 *     horizons, and the footnote ("estimated from the recent view trend — a range, not a promise")
 *     all signal a forecast, not a fact.
 *   - **No "right now" / live-ticking framing.** "T‑minus" evokes anticipation, but the caption
 *     reflects the twice-daily sweep (a "data as of …" line), never a live counter; plateaued and
 *     implausibly-distant videos are suppressed upstream so no "ETA: 400 days" can ever appear.
 */
export type CrystalBallLabels = Dictionary['crystalBall'];

/** One board row — a `predictions` entry enriched with its talent's display fields. */
export interface CrystalBallRow {
  videoId: string;
  talentId: string;
  /** Locale-resolved talent display name. */
  talentName: string;
  /** Talent brand/oshi-mark color (hex), for the leading dot. */
  talentColor: string;
  title: string;
  /** Current view count — the ring's "you are here" anchor. */
  currentViews: number;
  /** The next round-number milestone being chased. */
  targetMilestone: number;
  /** `currentViews / targetMilestone`, in (0, 1) — the ring fill fraction. */
  progress: number;
  /** Fitted trend rate (views/day) — shown as quiet context, not a promise. */
  viewsPerDay: number;
  /** Soonest honest ETA (days) — the low end of the displayed range. */
  etaDaysSoonest: number;
  /** Latest honest ETA (days) — the high end of the displayed range. */
  etaDaysLatest: number;
}

export interface CrystalBallProps {
  /** Prebuilt rows from `getPredictions` + roster join, computed on the server. */
  rows: CrystalBallRow[];
  /** ISO compute time of the snapshot, surfaced as "estimated as of …". */
  computedAt?: string | null;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: CrystalBallLabels;
  /** Active locale — drives `Intl` number/date formatting. */
  locale?: Locale;
  className?: string;
}

const DEFAULT_LABELS: CrystalBallLabels = {
  empty:
    'No countdowns just yet — once a climbing stream is on a confident path to its next milestone, its “Road to …” appears here.',
  listAria: 'Streams approaching a view milestone, the soonest expected first',
  roadTo: 'Road to {target}',
  tMinus: 'T‑minus ≈ {eta}',
  etaRange: '{low}–{high} {unit}',
  etaSingle: '{value} {unit}',
  unitDays: 'days',
  unitWeeks: 'weeks',
  unitMonths: 'months',
  perDayNow: '{count} views/day now',
  ringAria: '{title}: {percent} of the way to {target} views',
  footnote:
    'Estimated from each stream’s recent view trend and shown as a range, never an exact date — plateaued or far-off streams are left out rather than guessed at.',
  dataAsOf: 'Estimated as of {date}',
};

const ACCENT = '#a78bfa'; // violet-400 — the cool "oracle / crystal" forward-looking hue
const GRADIENT_ID = 'crystal-ring-fill';
const RING = 48; // viewBox is RING×RING
const STROKE = 5;
const RADIUS = (RING - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const CENTER = RING / 2;
const YOUTUBE_WATCH = 'https://www.youtube.com/watch?v=';

// ETA unit thresholds (days): keep the number small and the unit legible.
const DAYS_MAX = 14; // ≤ 2 weeks → speak in days
const WEEKS_MAX = 84; // ≤ 12 weeks → speak in weeks; beyond → months
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30;

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

/** Compact view counts — "1M", "950K", locale-aware ("100万" in ja). */
function formatCompact(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

/** A whole-percent string for the ring center + aria, e.g. "90%". */
function formatPercent(fraction: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
    fraction,
  );
}

/**
 * Render the ETA band as a coarsened, honest phrase: days for near milestones, then weeks, then
 * months for the far edge of the horizon. Always reads as an estimate (the "≈" lives in the
 * wrapping `tMinus` template); the lower bound is floored to at least 1 of its unit so the copy
 * never shows "0", and units coarsen with distance so we never imply day-level precision weeks out.
 */
function formatEta(soonest: number, latest: number, labels: CrystalBallLabels): string {
  let unit: string;
  let low: number;
  let high: number;
  if (latest <= DAYS_MAX) {
    unit = labels.unitDays;
    low = Math.max(1, soonest);
    high = Math.max(low, latest);
  } else if (latest <= WEEKS_MAX) {
    unit = labels.unitWeeks;
    low = Math.max(1, Math.floor(soonest / DAYS_PER_WEEK));
    high = Math.max(low, Math.ceil(latest / DAYS_PER_WEEK));
  } else {
    unit = labels.unitMonths;
    low = Math.max(1, Math.floor(soonest / DAYS_PER_MONTH));
    high = Math.max(low, Math.ceil(latest / DAYS_PER_MONTH));
  }
  return low === high
    ? fill(labels.etaSingle, { value: high, unit })
    : fill(labels.etaRange, { low, high, unit });
}

/** The radial progress ring: a faint full track + a violet arc filled to `progress`, from the top. */
function ProgressRing({
  progress,
  centerLabel,
  ariaLabel,
  videoId,
}: {
  progress: number;
  centerLabel: string;
  ariaLabel: string;
  videoId: string;
}) {
  const clamped = Math.min(1, Math.max(0, progress));
  const dash = clamped * CIRCUMFERENCE;

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${RING} ${RING}`}
      className="h-12 w-12 shrink-0"
      data-testid={`crystal-ring-${videoId}`}
    >
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE}
        className="text-white/10"
      />
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RADIUS}
        fill="none"
        stroke={`url(#${GRADIENT_ID})`}
        strokeWidth={STROKE}
        strokeLinecap="round"
        strokeDasharray={`${dash} ${CIRCUMFERENCE}`}
        transform={`rotate(-90 ${CENTER} ${CENTER})`}
      />
      <text
        x={CENTER}
        y={CENTER}
        textAnchor="middle"
        dominantBaseline="central"
        className="fill-white font-semibold"
        style={{ fontSize: '13px' }}
      >
        {centerLabel}
      </text>
    </svg>
  );
}

export function CrystalBall({
  rows,
  computedAt,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: CrystalBallProps) {
  if (rows.length === 0) {
    return (
      <div className={className} data-testid="crystal-ball">
        <p className="py-8 text-center text-sm text-white/50" data-testid="crystal-ball-empty">
          {labels.empty}
        </p>
      </div>
    );
  }

  const asOf =
    computedAt != null
      ? fill(labels.dataAsOf, {
          date: new Intl.DateTimeFormat(locale, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          }).format(new Date(computedAt)),
        })
      : null;

  return (
    <div className={className} data-testid="crystal-ball">
      {/* One shared gradient def, referenced by every ring's arc (avoids duplicate ids). */}
      <svg width="0" height="0" aria-hidden="true" className="absolute">
        <defs>
          <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c4b5fd" />
            <stop offset="100%" stopColor={ACCENT} />
          </linearGradient>
        </defs>
      </svg>

      <ol className="flex flex-col divide-y divide-white/5" aria-label={labels.listAria}>
        {rows.map((row) => {
          const target = formatCompact(row.targetMilestone, locale);
          const percent = formatPercent(row.progress, locale);
          const eta = formatEta(row.etaDaysSoonest, row.etaDaysLatest, labels);
          return (
            <li
              key={row.videoId}
              className="flex items-center gap-3 py-3 sm:gap-4"
              data-testid={`crystal-row-${row.videoId}`}
            >
              <ProgressRing
                progress={row.progress}
                centerLabel={percent}
                ariaLabel={fill(labels.ringAria, { title: row.title, percent, target })}
                videoId={row.videoId}
              />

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
                  data-testid={`crystal-link-${row.videoId}`}
                >
                  {row.title}
                </a>
                <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs">
                  <span className="font-semibold text-violet-300">
                    {fill(labels.roadTo, { target })}
                  </span>
                  <span
                    className="font-semibold text-violet-200 tabular-nums"
                    data-testid={`crystal-eta-${row.videoId}`}
                  >
                    {fill(labels.tMinus, { eta })}
                  </span>
                  <span className="text-white/40 tabular-nums">
                    {fill(labels.perDayNow, { count: formatCompact(row.viewsPerDay, locale) })}
                  </span>
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-col gap-1 text-xs text-white/40">
        <p data-testid="crystal-ball-footnote">{labels.footnote}</p>
        {asOf && <p data-testid="crystal-ball-as-of">{asOf}</p>}
      </div>
    </div>
  );
}
