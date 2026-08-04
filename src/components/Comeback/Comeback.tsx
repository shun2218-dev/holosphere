import { Icon } from '@/components/ui/Icon';
import { RankingBoard } from '@/components/ui/RankingBoard/RankingBoard';
import { SparklineGradient, TrendSparkline } from '@/components/VideoRow/TrendSparkline';
import { VideoRow } from '@/components/VideoRow/VideoRow';
import type { TalentRef, VideoRef } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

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

/** One board row — a `comebacks` entry paired with the refs it is displayed through. */
export interface ComebackRow {
  /** 1-based rank (the entries are pre-sorted by surge ratio). */
  rank: number;
  /** The resurfacing video. */
  video: VideoRef;
  /** Who made it. */
  talent: TalentRef;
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
const DAYS_PER_YEAR = 365;
const DAYS_PER_MONTH = 30;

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

export function Comeback({
  rows,
  computedAt,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: ComebackProps) {
  const asOf =
    computedAt != null
      ? fillTemplate(labels.dataAsOf, { date: formatDate(computedAt, locale) })
      : null;

  return (
    <RankingBoard
      testId="comeback"
      className={className}
      empty={rows.length === 0}
      emptyText={labels.empty}
      listAria={labels.listAria}
      footnote={labels.footnote}
      dataAsOf={asOf}
      defs={<SparklineGradient id={GRADIENT_ID} accent={ACCENT} />}
    >
      {rows.map((row) => (
        <VideoRow
          key={row.video.id}
          testIdPrefix="comeback"
          video={row.video}
          talent={row.talent}
          talentExtra={
            <>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span className="shrink-0 text-white/40">
                {fillTemplate(labels.firstAired, { ago: formatAge(row.ageDays, locale) })}
              </span>
            </>
          }
          leading={
            <span
              aria-hidden="true"
              className="flex w-9 shrink-0 items-center justify-center gap-0.5 text-sm font-bold tabular-nums text-amber-300"
            >
              {row.rank <= 3 ? <Icon name="gem" /> : null}
              {fillTemplate(labels.rank, { rank: row.rank })}
            </span>
          }
          trailing={
            <TrendSparkline
              spark={row.spark}
              gradientId={GRADIENT_ID}
              accent={ACCENT}
              testId={`comeback-spark-${row.video.id}`}
              ariaLabel={fillTemplate(labels.sparklineAria, { title: row.video.title })}
            />
          }
        >
          <span className="font-semibold text-amber-300 tabular-nums">
            {fillTemplate(labels.viewsPerDay, { count: formatCount(row.viewsPerDay, locale) })}
          </span>
          <span className="font-medium text-amber-200/70 tabular-nums">
            {fillTemplate(labels.surge, { multiple: formatMultiple(row.surgeRatio, locale) })}
          </span>
          <span className="text-white/45">{labels.trendingAgain}</span>
        </VideoRow>
      ))}
    </RankingBoard>
  );
}
