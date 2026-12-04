import type { TopVideo } from '@/db/queries';
import { viewGainStat } from '@/domain/talent/talent-frame';
import { axisTicks, type ViewGains, type ViewSegment } from '@/domain/talent/weekly-views';
import type { Locale } from '@/i18n/config';
import { sentenceGap } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

/**
 * Fill a template, keeping each value on one line: the label above the striped bar is
 * narrow on a phone, and 「6週」 or 「10月24日」 broken in two is hard to read.
 */
function fillUnbroken(template: string, vars: Record<string, string>) {
  return template.split(/(\{\w+\})/).map((part) => {
    const key = /^\{(\w+)\}$/.exec(part)?.[1];
    return key === undefined ? (
      part
    ) : (
      <span key={part} className="whitespace-nowrap">
        {vars[key] ?? ''}
      </span>
    );
  });
}

export interface TalentViewsProps {
  /** From `buildViewGains`; null when there are fewer than two days to compare. */
  gains: ViewGains | null;
  /** How many of their own videos the totals add up. */
  videoCount: number;
  /** Their most-viewed videos, most first. The first 5 show; up to 5 more open below. */
  topVideos: readonly TopVideo[];
  /** 「2026年9月24日デビュー」, for the empty state. */
  debut: string;
  /** The summary's name for the same figure (「90日間の再生」), for the empty state. */
  statLabel: string;
  locale: Locale;
  labels: Dictionary['talent']['views'];
}

/** A UTC day (`YYYY-MM-DD`) in words. */
function formatDay(day: string, locale: Locale, withYear: boolean): string {
  return new Intl.DateTimeFormat(locale, {
    ...(withYear ? { year: 'numeric' } : {}),
    month: withYear ? 'long' : 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** `9月`, `Sep`. */
function formatMonth(month: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
}

/** The day after a `YYYY-MM-DD` day: a bar's `start` is the last day before it. */
function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/** The lowest a non-zero bar can be, so a small week still shows (% of the chart). */
const MIN_BAR = 2;
/** A run without records gets its words above it from this share of the chart's width. */
const GAP_LABEL_MIN_WIDTH = 0.25;
/**
 * A bar gets its number above it (PC only) from this many days wide: a few first days
 * make a bar too narrow for 「423万」, which would run into the next bar's number.
 */
const MIN_LABEL_DAYS = 5;
/** How many of their most viewed videos show before 「10位まで見る」. */
const TOP_SHOWN = 5;

/** Views per week: a bar's height, so a short or merged bar compares with a week. */
const weeklyRate = (segment: ViewSegment) =>
  segment.days > 0 ? (segment.views / segment.days) * 7 : 0;

/**
 * The talent page's 再生数 section (#386, #432): how many views their own channel gained
 * lately and their most-viewed videos. Each bar is as wide as its days and as tall as its
 * views per week, so the bars add up to the headline: the days before the oldest whole
 * week are a narrower bar, and a run of weeks without a record is one striped bar whose
 * total is known even though its weeks' are not. Server-rendered, no chart library and no
 * client JS. Measured only against their own history.
 *
 * The page wraps it in `<section id="views" aria-labelledby="views-heading">`, so
 * the table of contents can link to it while it streams in.
 */
export function TalentViews({
  gains,
  videoCount,
  topVideos,
  debut,
  statLabel,
  locale,
  labels,
}: TalentViewsProps) {
  const count = (value: number) =>
    fillTemplate(labels.count, { count: formatCount(value, locale) });
  // The same figure, sign and unit as the page's summary (`+4,871` + `万`; `0` has no sign).
  const big = gains ? viewGainStat(gains, locale) : null;

  return (
    <div data-testid="talent-views">
      <h2
        id="views-heading"
        className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
      >
        {labels.heading}
      </h2>

      {gains && big ? (
        <>
          <p
            className="mt-2 font-light text-[44px] leading-[1.15] tracking-[-0.04em] tabular-nums md:mt-3 md:text-[56px]"
            data-testid="talent-views-total"
          >
            {big.value}
            <span className="text-lg tracking-normal md:text-[22px]">
              {big.unit}
              {labels.unit}
            </span>
          </p>
          <p className="mt-1 text-[13px] text-muted">
            {fillTemplate(labels.sentence, {
              days: `${gains.days}`,
              from: formatDay(gains.from, locale, true),
              to: formatDay(gains.to, locale, true),
              count: new Intl.NumberFormat(locale).format(videoCount),
            })}
            {gains.addsUp ? `${sentenceGap(locale)}${labels.addsUp}` : null}
          </p>
          <ViewBars gains={gains} locale={locale} labels={labels} count={count} />
        </>
      ) : (
        <div data-testid="talent-views-empty">
          <p className="mt-2 font-light text-xl leading-normal md:mt-3 md:text-[28px] md:leading-[1.4]">
            {labels.empty}
          </p>
          <p className="mt-1.5 text-[13px] text-muted">
            <span className="lg:hidden">
              {fillTemplate(labels.emptyNote, { debut, stat: statLabel })}
            </span>
            <span className="max-lg:hidden">
              {fillTemplate(labels.emptyNoteWide, { debut, stat: statLabel })}
            </span>
          </p>
        </div>
      )}

      {topVideos.length > 0 ? (
        <>
          <h3 className="mt-8 mb-1 font-normal text-base md:mt-11 md:mb-1.5 md:text-lg">
            {labels.topHeading}
          </h3>
          <TopList videos={topVideos.slice(0, TOP_SHOWN)} first={1} count={count} />
          {topVideos.length > TOP_SHOWN ? (
            // Native disclosure: no client JS. Once open, the rest follow the first five.
            <details className="group" data-testid="talent-top-videos-more">
              <summary className="mt-2.5 inline-flex min-h-11 cursor-pointer list-none items-center text-sm underline underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus group-open:hidden [&::-webkit-details-marker]:hidden">
                {labels.more}
              </summary>
              <TopList videos={topVideos.slice(TOP_SHOWN)} first={TOP_SHOWN + 1} count={count} />
            </details>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function TopList({
  videos,
  first,
  count,
}: {
  videos: readonly TopVideo[];
  first: number;
  count: (value: number) => string;
}) {
  return (
    <ol start={first} data-testid={first === 1 ? 'talent-top-videos' : undefined}>
      {videos.map((video, index) => (
        <li
          key={video.id}
          className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2.5 border-white/14 border-t text-sm tabular-nums md:grid-cols-[32px_minmax(0,1fr)_auto] md:gap-3 md:text-base"
        >
          <span className="text-muted">{first + index}</span>
          <a
            href={`https://www.youtube.com/watch?v=${video.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center py-2 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none"
          >
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{video.title}</span>
          </a>
          <span className="text-right">{count(video.viewCount)}</span>
        </li>
      ))}
    </ol>
  );
}

/** The bars, their labels and the axis under them. */
function ViewBars({
  gains,
  locale,
  labels,
  count,
}: {
  gains: ViewGains;
  locale: Locale;
  labels: Dictionary['talent']['views'];
  count: (value: number) => string;
}) {
  const { segments } = gains;
  const max = Math.max(0, ...segments.map(weeklyRate));
  const span = (segment: ViewSegment) => {
    if (segment.days % 7 === 0) {
      const weeks = segment.days / 7;
      return weeks === 1 ? labels.spanWeek : fillTemplate(labels.spanWeeks, { count: weeks });
    }
    return segment.days === 1
      ? labels.spanDay
      : fillTemplate(labels.spanDays, { count: segment.days });
  };
  const range = (segment: ViewSegment) =>
    fillTemplate(labels.gapRange, {
      from: formatDay(nextDay(segment.start), locale, false),
      to: formatDay(segment.end, locale, false),
      span: span(segment),
    });
  const total = gains.days;
  // The widest run without records gets its words above it, when there is room.
  const gaps = segments.filter((segment) => !segment.recorded);
  const widest = gaps.reduce<ViewSegment | null>(
    (best, segment) => (best === null || segment.days > best.days ? segment : best),
    null,
  );
  const labelled = widest !== null && widest.days / total >= GAP_LABEL_MIN_WIDTH ? widest : null;
  const unlabelledGap = gaps.some((segment) => segment !== labelled);
  // The busiest whole week with a record, for a phone, which has no labels on the bars.
  // Only when there are two weeks or more to compare: one week is no "busiest".
  const wholeWeeks = segments.filter((segment) => segment.kind === 'week' && segment.days === 7);
  const peak =
    wholeWeeks.length < 2
      ? null
      : wholeWeeks.reduce((best, segment) => (segment.views > best.views ? segment : best));
  // Where a segment starts and how wide it is, allowing for the gaps between the bars:
  // with `flex: days 1 0` each bar gets its share of the width the gaps leave.
  const gapsWidth = `${segments.length - 1} * var(--bar-gap)`;
  const share = (days: number) => `(100% - ${gapsWidth}) * ${days / total}`;
  const ticks = axisTicks(gains);
  const labelledHeight = labelled && max > 0 ? (weeklyRate(labelled) / max) * 100 : 0;

  const aria = segments
    .map((segment) => {
      if (!segment.recorded) {
        return fillTemplate(labels.barsAriaGap, {
          range: range(segment),
          views: count(segment.views),
        });
      }
      // A whole week by its last day; the first days, or a short week, by both ends.
      return segment.kind === 'week' && segment.days === 7
        ? fillTemplate(labels.barsAriaWeek, {
            date: formatDay(segment.end, locale, false),
            views: count(segment.views),
          })
        : fillTemplate(labels.barsAriaShortWeek, {
            from: formatDay(nextDay(segment.start), locale, false),
            to: formatDay(segment.end, locale, false),
            views: count(segment.views),
          });
    })
    .join(locale === 'ja' ? '、' : ', ');

  return (
    <>
      <div
        role="img"
        aria-label={fillTemplate(labels.barsAria, { weeks: aria })}
        className={
          labelled
            ? 'relative mt-26 flex h-[110px] items-end gap-(--bar-gap) [--bar-gap:3px] md:mt-36 md:h-40 md:[--bar-gap:6px]'
            : 'relative mt-5 flex h-24 items-end gap-(--bar-gap) [--bar-gap:3px] md:mt-10 md:h-[140px] md:[--bar-gap:6px]'
        }
        data-testid="talent-views-bars"
      >
        {segments.map((segment) => {
          const rate = weeklyRate(segment);
          const height = max === 0 || rate === 0 ? 0 : Math.max(MIN_BAR, (rate / max) * 100);
          return (
            <span
              key={segment.end}
              data-kind={segment.kind}
              className={
                segment.recorded
                  ? 'relative min-w-0 rounded-[2px] bg-white/42'
                  : 'relative min-w-0 rounded-[2px] bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--color-accent)_33%,transparent)_0_6px,transparent_6px_12px)] shadow-[inset_0_2px_0_var(--color-accent)]'
              }
              style={{ flex: `${segment.days} 1 0`, height: `${height}%` }}
            >
              {segment === labelled || segment.days < MIN_LABEL_DAYS ? null : (
                <span
                  aria-hidden="true"
                  className="absolute right-0 bottom-full left-0 whitespace-nowrap pb-1 text-center text-muted text-xs max-md:hidden"
                >
                  {formatCount(segment.views, locale)}
                </span>
              )}
            </span>
          );
        })}
        {labelled ? (
          // Above the striped bar: its days, its total, and why it is one bar.
          <span
            aria-hidden="true"
            className="absolute text-center tabular-nums"
            style={{
              width: `calc(${share(labelled.days)})`,
              left: `calc(${share(
                segments
                  .slice(0, segments.indexOf(labelled))
                  .reduce((sum, segment) => sum + segment.days, 0),
              )} + ${segments.indexOf(labelled)} * var(--bar-gap))`,
              bottom: `calc(${labelledHeight}% + 8px)`,
            }}
            data-testid="talent-views-gap"
          >
            <span className="block text-xs md:text-[13px]">
              {fillUnbroken(labels.gapRange, {
                from: formatDay(nextDay(labelled.start), locale, false),
                to: formatDay(labelled.end, locale, false),
                span: span(labelled),
              })}
            </span>
            <span className="block font-light text-[19px] text-accent md:text-[22px]">
              +{count(labelled.views)}
            </span>
            <span className="block text-[11px] text-muted leading-normal md:hidden">
              {fillUnbroken(labels.gapShort, { span: span(labelled) })}
            </span>
            <span className="block text-muted text-xs leading-[1.6] max-md:hidden">
              {labels.gapUnknown}
              <br />
              {fillTemplate(labels.gapHeight, {
                span: span(labelled),
                views: count(Math.round(weeklyRate(labelled))),
              })}
            </span>
          </span>
        ) : null}
      </div>
      <div aria-hidden="true" className="relative mt-1.5 h-5 text-muted text-xs">
        <span className="absolute left-0">
          <span className="md:hidden">{formatMonth(gains.from.slice(0, 7), locale)}</span>
          <span className="max-md:hidden">{formatDay(gains.from, locale, false)}</span>
        </span>
        {ticks.map((tick) => (
          <span
            key={tick.month}
            className="absolute whitespace-nowrap"
            style={{ left: `${tick.left * 100}%` }}
          >
            {formatMonth(tick.month, locale)}
          </span>
        ))}
        <span className="absolute right-0">
          <span className="md:hidden">{formatMonth(gains.to.slice(0, 7), locale)}</span>
          <span className="max-md:hidden">{formatDay(gains.to, locale, false)}</span>
        </span>
      </div>
      {peak ? (
        <p
          className="mt-2.5 text-muted text-xs leading-[1.7] md:hidden"
          data-testid="talent-views-peak"
        >
          {fillTemplate(labels.peak, {
            date: formatDay(peak.end, locale, false),
            views: count(peak.views),
          })}
        </p>
      ) : null}
      {unlabelledGap ? (
        <p className="mt-2 text-muted text-xs" data-testid="talent-views-gap-note">
          {labels.gapNote}
        </p>
      ) : null}
    </>
  );
}
