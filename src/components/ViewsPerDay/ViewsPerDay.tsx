import { LEAD_FIGURE, SECTION_HEADING, SECTION_LEAD } from '@/components/ui/type-scale';
import type { FandomPulsePoint } from '@/domain/analytics';
import { layoutPulse, summarizePulse } from '@/domain/fandom-pulse';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillNodes } from '@/utils/fill-nodes';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export type ViewsPerDayLabels = Dictionary['activity']['pulse'];

export interface ViewsPerDayProps {
  /** The `fandom_pulse` snapshot's readings, ascending by time. */
  points: readonly FandomPulsePoint[];
  labels: ViewsPerDayLabels;
  locale: Locale;
  className?: string;
}

/** "11月27日" / "Nov 27", in Japan time. */
function formatDay(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Tokyo',
  }).format(new Date(iso));
}

/**
 * 「全体の再生の増え方」 (#419): one bar for each reading the snapshot has, the latest
 * in the accent colour, under a sentence with the latest views per day. The change
 * from a week before is said only when there is the same sweep a week before; without
 * one there is no comparison rather than an invented one.
 *
 * The bars sit on a time axis (`layoutPulse`): the readings aren't evenly spaced, so a
 * long stretch without readings shows as a dashed line, and the dates under the bars
 * and the caption's span and count are the readings' own. A Server Component.
 */
export function ViewsPerDay({ points, labels, locale, className }: ViewsPerDayProps) {
  const summary = summarizePulse(points);
  const headingId = 'fandom-pulse-heading';

  if (!summary) {
    return (
      <section aria-labelledby={headingId} className={className} data-testid="views-per-day">
        <h2 id={headingId} className={SECTION_HEADING}>
          {labels.heading}
        </h2>
        <p className="mt-4 text-muted" data-testid="views-per-day-empty">
          {labels.empty}
        </p>
      </section>
    );
  }

  const last = summary.latest;
  const layout = layoutPulse(points);
  const startDay = formatDay(points[0].capturedAt, locale);
  const endDay = formatDay(last.capturedAt, locale);
  const percent =
    summary.change === null
      ? null
      : new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
          Math.abs(summary.change),
        );
  const change =
    summary.change === null || percent === null
      ? null
      : Math.round(Math.abs(summary.change) * 100) === 0
        ? labels.same
        : fillNodes(summary.change > 0 ? labels.more : labels.fewer, {
            percent: <span className="text-accent">{percent}</span>,
          });

  return (
    <section aria-labelledby={headingId} className={className} data-testid="views-per-day">
      <h2 id={headingId} className={SECTION_HEADING}>
        {labels.heading}
      </h2>
      <p className={cn(SECTION_LEAD, 'mt-3 md:mt-3.5')} data-testid="views-per-day-headline">
        {fillNodes(labels.headline, {
          value: <span className={LEAD_FIGURE}>{formatCount(last.viewsPerDay, locale)}</span>,
        })}
        {change}
      </p>

      <div
        role="img"
        aria-label={fillTemplate(points.length === 1 ? labels.chartAriaOne : labels.chartAria, {
          count: points.length,
          start: startDay,
          end: endDay,
        })}
        className="relative mt-6 h-28 md:mt-7 md:h-40"
        data-testid="views-per-day-bars"
      >
        {layout.gaps.map((gap) => (
          <span
            key={gap.left}
            className="absolute bottom-0 border-white/40 border-b border-dashed"
            style={{ left: `${gap.left}%`, width: `${gap.width}%` }}
            data-testid="views-per-day-gap"
          />
        ))}
        {layout.bars.map((bar, index) => (
          <span
            key={bar.point.capturedAt}
            className={cn(
              'absolute bottom-0 rounded-[2px]',
              index === layout.bars.length - 1 ? 'bg-accent' : 'bg-white/40',
            )}
            style={{ left: `${bar.left}%`, width: `${bar.width}%`, height: `${bar.height}%` }}
            data-testid="views-per-day-bar"
          />
        ))}
      </div>
      <p className="relative mt-2 h-4 text-muted text-xs" aria-hidden="true">
        {layout.labels.map((label, index) => (
          <span
            key={label.capturedAt}
            className="absolute top-0 whitespace-nowrap"
            style={
              index > 0 && index === layout.labels.length - 1
                ? { right: 0 }
                : { left: `${label.left}%` }
            }
          >
            {formatDay(label.capturedAt, locale)}
          </span>
        ))}
      </p>
      <p className="mt-3 text-muted text-xs md:text-[13px]" data-testid="views-per-day-caption">
        {fillTemplate(points.length === 1 ? labels.captionOne : labels.caption, {
          count: points.length,
          start: startDay,
          end: endDay,
        })}
        {layout.gaps.length > 0 ? labels.gapNote : null}
      </p>
    </section>
  );
}
