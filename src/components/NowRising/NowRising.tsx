import { Icon } from '@/components/ui/Icon';
import { RankingBoard } from '@/components/ui/RankingBoard/RankingBoard';
import { SparklineGradient, TrendSparkline } from '@/components/VideoRow/TrendSparkline';
import { VideoRow } from '@/components/VideoRow/VideoRow';
import type { TalentRef, VideoRef } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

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
 *
 * The shell, the row, and the sparkline are the shared object-view components
 * (`RankingBoard` / `VideoRow` / `TrendSparkline`); what remains here is what is
 * genuinely Now Rising's own — the fire-marked rank and the rising-rate line.
 */
export type NowRisingLabels = Dictionary['nowRising'];

/** One board row — a `now_rising` entry paired with the refs it is displayed through. */
export interface NowRisingRow {
  /** 1-based rank (the entries are pre-sorted by the builder). */
  rank: number;
  /** The rising video. */
  video: VideoRef;
  /** Who made it. */
  talent: TalentRef;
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

export function NowRising({
  rows,
  computedAt,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: NowRisingProps) {
  const asOf =
    computedAt != null
      ? fillTemplate(labels.dataAsOf, { date: formatDate(computedAt, locale) })
      : null;

  return (
    <RankingBoard
      testId="now-rising"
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
          testIdPrefix="now-rising"
          video={row.video}
          talent={row.talent}
          leading={
            <span
              aria-hidden="true"
              className="flex w-9 shrink-0 items-center justify-center gap-0.5 text-sm font-bold tabular-nums text-fuchsia-300"
            >
              {row.rank <= 3 ? <Icon name="fire" /> : null}
              {fillTemplate(labels.rank, { rank: row.rank })}
            </span>
          }
          trailing={
            <TrendSparkline
              spark={row.spark}
              gradientId={GRADIENT_ID}
              accent={ACCENT}
              testId={`now-rising-spark-${row.video.id}`}
              ariaLabel={fillTemplate(labels.sparklineAria, { title: row.video.title })}
            />
          }
        >
          <span className="font-semibold text-fuchsia-300 tabular-nums">
            {fillTemplate(labels.viewsPerDay, { count: formatCount(row.viewsPerDay, locale) })}
          </span>
          <span className="inline-flex items-center gap-0.5 text-white/45">
            <Icon name="caret-up" />
            {labels.rising}
          </span>
        </VideoRow>
      ))}
    </RankingBoard>
  );
}
