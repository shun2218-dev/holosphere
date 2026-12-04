import type { TopVideo } from '@/db/queries';
import { viewGainStat } from '@/domain/talent/talent-frame';
import { monthTicks, type ViewGains } from '@/domain/talent/weekly-views';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export interface TalentViewsProps {
  /** From `buildViewGains`; null when there are fewer than two days to compare. */
  gains: ViewGains | null;
  /** How many of their own videos the totals add up. */
  videoCount: number;
  /** Their most-viewed videos, most first. */
  topVideos: readonly TopVideo[];
  /**
   * Why there are no bars yet, already formatted (#427): since when their views have
   * been recorded, and that a gain needs readings on two days. Shown when `gains` is null.
   */
  pendingReason: string;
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

/** The lowest a non-zero bar can be, so a small week still shows (% of the chart). */
const MIN_BAR = 2;

/**
 * The talent page's 再生数 section (#386): how many views their own channel gained
 * lately, a bar per week, and their most-viewed videos. Server-rendered CSS bars,
 * no chart library and no client JS. Measured only against their own history.
 *
 * The page wraps it in `<section id="views" aria-labelledby="views-heading">`, so
 * the table of contents can link to it while it streams in.
 */
export function TalentViews({
  gains,
  videoCount,
  topVideos,
  pendingReason,
  locale,
  labels,
}: TalentViewsProps) {
  const weeks = gains?.weeks ?? [];
  const max = Math.max(0, ...weeks.map((week) => week.views ?? 0));
  const hasUnrecorded = weeks.some((week) => week.views === null);
  const ticks = monthTicks(weeks);
  const count = (value: number) =>
    fillTemplate(labels.count, { count: formatCount(value, locale) });
  /** A week's number for the screen reader: 「記録なし」 when there is none. */
  const weekViews = (views: number | null) => (views === null ? labels.noRecord : count(views));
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
          </p>

          <div
            role="img"
            aria-label={fillTemplate(labels.barsAria, {
              weeks: weeks
                .map((week) =>
                  // A short week (under 7 days of data) is read with its real first and last day.
                  week.days < 7
                    ? fillTemplate(labels.barsAriaShortWeek, {
                        from: formatDay(week.start, locale, false),
                        to: formatDay(week.end, locale, false),
                        views: weekViews(week.views),
                      })
                    : fillTemplate(labels.barsAriaWeek, {
                        date: formatDay(week.end, locale, false),
                        views: weekViews(week.views),
                      }),
                )
                .join(locale === 'ja' ? '、' : ', '),
            })}
            className="mt-5 flex h-24 items-end gap-1 md:mt-6 md:h-[140px] md:gap-1.5"
            data-testid="talent-views-bars"
          >
            {weeks.map((week, index) => {
              // 記録なし (#395): a dotted outline the full height, never a bar.
              if (week.views === null) {
                return (
                  <span
                    key={week.end}
                    data-unrecorded=""
                    className="h-full min-w-0 flex-1 rounded-[2px] border border-white/42 border-dashed"
                  />
                );
              }
              const height =
                max === 0 || week.views === 0 ? 0 : Math.max(MIN_BAR, (week.views / max) * 100);
              return (
                <span
                  key={week.end}
                  className={
                    index === weeks.length - 1
                      ? 'min-w-0 flex-1 rounded-[2px] bg-accent'
                      : 'min-w-0 flex-1 rounded-[2px] bg-white/42'
                  }
                  style={{ height: `${height}%` }}
                />
              );
            })}
          </div>
          {ticks.length > 0 ? (
            <div aria-hidden="true" className="relative mt-1.5 h-[18px] text-xs text-muted">
              {ticks.map((tick) => (
                <span
                  key={tick.month}
                  className="absolute top-0 whitespace-nowrap"
                  style={{ left: `${(tick.index / weeks.length) * 100}%` }}
                >
                  {formatMonth(tick.month, locale)}
                </span>
              ))}
            </div>
          ) : null}
          {hasUnrecorded ? (
            <p className="mt-2 text-xs text-muted" data-testid="talent-views-unrecorded-note">
              {labels.noRecordNote}
            </p>
          ) : null}
        </>
      ) : (
        <div data-testid="talent-views-empty">
          <p className="mt-3 font-light text-[20px] leading-[1.5] md:text-[22px]">
            {labels.pendingHeading}
          </p>
          <p className="mt-1.5 max-w-[44em] text-[13px] text-muted leading-[1.8]">
            {pendingReason}
          </p>
        </div>
      )}

      {topVideos.length > 0 ? (
        <>
          <h3 className="mt-8 mb-1 font-normal text-base md:mt-11 md:mb-1.5 md:text-lg">
            {labels.topHeading}
          </h3>
          <ol data-testid="talent-top-videos">
            {topVideos.map((video, index) => (
              <li
                key={video.id}
                className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2.5 border-white/14 border-t text-sm tabular-nums md:grid-cols-[32px_minmax(0,1fr)_auto] md:gap-3 md:text-base"
              >
                <span className="text-muted">{index + 1}</span>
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
        </>
      ) : null}
    </div>
  );
}
