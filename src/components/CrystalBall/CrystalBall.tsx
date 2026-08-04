import { RankingBoard } from '@/components/ui/RankingBoard/RankingBoard';
import { VideoRow } from '@/components/VideoRow/VideoRow';
import type { TalentRef, VideoRef } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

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

/** One board row — a `predictions` entry paired with the refs it is displayed through. */
export interface CrystalBallRow {
  /** The video chasing the milestone. */
  video: VideoRef;
  /** Who made it. */
  talent: TalentRef;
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

// ETA unit thresholds (days): keep the number small and the unit legible.
const DAYS_MAX = 14; // ≤ 2 weeks → speak in days
const WEEKS_MAX = 84; // ≤ 12 weeks → speak in weeks; beyond → months
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30;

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
    ? fillTemplate(labels.etaSingle, { value: high, unit })
    : fillTemplate(labels.etaRange, { low, high, unit });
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
  const asOf =
    computedAt != null
      ? fillTemplate(labels.dataAsOf, {
          date: new Intl.DateTimeFormat(locale, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          }).format(new Date(computedAt)),
        })
      : null;

  return (
    <RankingBoard
      testId="crystal-ball"
      className={className}
      empty={rows.length === 0}
      emptyText={labels.empty}
      listAria={labels.listAria}
      footnote={labels.footnote}
      dataAsOf={asOf}
      defs={
        /* One shared gradient def, referenced by every ring's arc (avoids duplicate ids). */
        <svg width="0" height="0" aria-hidden="true" className="absolute">
          <defs>
            <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#c4b5fd" />
              <stop offset="100%" stopColor={ACCENT} />
            </linearGradient>
          </defs>
        </svg>
      }
    >
      {rows.map((row) => {
        const target = formatCompact(row.targetMilestone, locale);
        const percent = formatPercent(row.progress, locale);
        const eta = formatEta(row.etaDaysSoonest, row.etaDaysLatest, labels);
        return (
          <VideoRow
            key={row.video.id}
            testIdPrefix="crystal"
            video={row.video}
            talent={row.talent}
            leading={
              <ProgressRing
                progress={row.progress}
                centerLabel={percent}
                ariaLabel={fillTemplate(labels.ringAria, {
                  title: row.video.title,
                  percent,
                  target,
                })}
                videoId={row.video.id}
              />
            }
          >
            <span className="font-semibold text-violet-300">
              {fillTemplate(labels.roadTo, { target })}
            </span>
            <span
              className="font-semibold text-violet-200 tabular-nums"
              data-testid={`crystal-eta-${row.video.id}`}
            >
              {fillTemplate(labels.tMinus, { eta })}
            </span>
            <span className="text-white/40 tabular-nums">
              {fillTemplate(labels.perDayNow, { count: formatCompact(row.viewsPerDay, locale) })}
            </span>
          </VideoRow>
        );
      })}
    </RankingBoard>
  );
}
