import { LEAD_FIGURE, SECTION_HEADING, SECTION_LEAD } from '@/components/ui/type-scale';
import type { FandomPulsePoint } from '@/domain/analytics';
import { summarizePulse } from '@/domain/fandom-pulse';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillNodes } from '@/utils/fill-nodes';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export type FandomPulseLabels = Dictionary['activity']['pulse'];

export interface FandomPulseProps {
  /** The `fandom_pulse` snapshot's readings, ascending by time. */
  points: readonly FandomPulsePoint[];
  labels: FandomPulseLabels;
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
 * from a week before is said only when there is a reading about a week before; with
 * fewer readings there is no comparison rather than an invented one. The dates under
 * the bars are the readings' own. A Server Component with no client JS.
 */
export function FandomPulse({ points, labels, locale, className }: FandomPulseProps) {
  const summary = summarizePulse(points);
  const headingId = 'fandom-pulse-heading';

  if (!summary) {
    return (
      <section aria-labelledby={headingId} className={className} data-testid="fandom-pulse">
        <h2 id={headingId} className={SECTION_HEADING}>
          {labels.heading}
        </h2>
        <p className="mt-4 text-muted" data-testid="fandom-pulse-empty">
          {labels.empty}
        </p>
      </section>
    );
  }

  const max = Math.max(...points.map((p) => p.viewsPerDay));
  const first = points[0];
  const last = summary.latest;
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
    <section aria-labelledby={headingId} className={className} data-testid="fandom-pulse">
      <h2 id={headingId} className={SECTION_HEADING}>
        {labels.heading}
      </h2>
      <p className={cn(SECTION_LEAD, 'mt-3 md:mt-3.5')} data-testid="fandom-pulse-headline">
        {fillNodes(labels.headline, {
          value: <span className={LEAD_FIGURE}>{formatCount(last.viewsPerDay, locale)}</span>,
        })}
        {change}
      </p>

      <div
        role="img"
        aria-label={fillTemplate(labels.chartAria, {
          count: points.length,
          start: formatDay(first.capturedAt, locale),
          end: formatDay(last.capturedAt, locale),
        })}
        className="mt-6 flex h-28 items-end gap-1 md:mt-7 md:h-40 md:gap-2"
        data-testid="fandom-pulse-bars"
      >
        {points.map((point, index) => (
          <span
            key={point.capturedAt}
            className={cn(
              'min-w-0 flex-1 rounded-[2px]',
              index === points.length - 1 ? 'bg-accent' : 'bg-white/40',
            )}
            style={{ height: `${max > 0 ? Math.max(1, (point.viewsPerDay / max) * 100) : 1}%` }}
          />
        ))}
      </div>
      <p className="mt-2 flex justify-between text-muted text-xs" aria-hidden="true">
        <span>{formatDay(first.capturedAt, locale)}</span>
        {points.length > 1 ? <span>{formatDay(last.capturedAt, locale)}</span> : null}
      </p>
      <p className="mt-3 text-muted text-xs md:text-[13px]">{labels.caption}</p>
    </section>
  );
}
