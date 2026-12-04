import type { CollabShare as CollabShareData } from '@/domain/collab/collab-share';
import type { Locale } from '@/i18n/config';
import { joinSentences } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillAround, fillTemplate } from '@/utils/template';

export type CollabShareLabels = Dictionary['collabView']['share'];

export interface CollabShareProps {
  /** From `buildCollabShare`. */
  share: CollabShareData;
  labels: CollabShareLabels;
  locale: Locale;
  className?: string;
}

const percentOf = (share: number): number => Math.round(share * 100);

/**
 * 「コラボの割合」 (#418): one bar per year, the share of that year's streams that
 * were collabs (`buildCollabShare` says what counts). The sentence says the newest
 * year's share, and that bar is the accent colour. Bars are scaled to the highest
 * share, and each one carries its number for screen readers. A Server Component.
 */
export function CollabShare({ share, labels, locale, className }: CollabShareProps) {
  const { years, latest } = share;
  const last = years.at(-1);
  if (!last) {
    return (
      <p className={cn('text-muted', className)} data-testid="collab-share-empty">
        {labels.empty}
      </p>
    );
  }

  const highest = Math.max(...years.map((year) => year.share));
  const sentence = (template: string) => {
    const [before, after] = fillAround(template, 'percent', { year: last.year });
    return (
      <>
        {before}
        <span className="font-light text-[30px] tabular-nums md:text-[44px]">
          {percentOf(last.share)}
        </span>
        {after}
      </>
    );
  };
  const latestDay = latest
    ? new Intl.DateTimeFormat(locale, {
        month: 'long',
        day: 'numeric',
        timeZone: 'Asia/Tokyo',
      }).format(new Date(latest))
    : null;

  return (
    <div className={className} data-testid="collab-share">
      <p className="text-base md:text-xl" data-testid="collab-share-headline">
        {/* The long sentence leaves one character on a line of its own on a phone. */}
        <span className="md:hidden">{sentence(labels.headlineShort)}</span>
        <span className="hidden md:inline">{sentence(labels.headline)}</span>
      </p>
      <ol
        aria-label={labels.chartAria}
        className="mt-[18px] flex max-w-[900px] gap-1.5 md:mt-7 md:gap-2.5"
      >
        {years.map((year, index) => {
          const isLast = index === years.length - 1;
          const isEnd = index === 0 || isLast;
          return (
            <li
              key={year.year}
              className="flex min-w-0 flex-1 flex-col"
              data-testid={`collab-share-${year.year}`}
            >
              <span aria-hidden="true" className="flex h-[110px] items-end md:h-[140px]">
                <span
                  className={cn('block w-full rounded-[2px]', isLast ? 'bg-accent' : 'bg-white/40')}
                  style={{
                    height: highest > 0 ? `${(year.share / highest) * 100}%` : 0,
                    minHeight: year.collabs > 0 ? 2 : 0,
                  }}
                />
              </span>
              {/* A phone has room for the first and last years only. */}
              <span
                aria-hidden="true"
                className={cn(
                  'mt-1.5 text-[11px] text-muted tabular-nums md:mt-2 md:block md:text-center md:text-xs',
                  isEnd ? 'block' : 'hidden',
                  isLast && 'text-right',
                )}
              >
                {year.year}
              </span>
              <span className="sr-only">
                {fillTemplate(labels.bar, { year: year.year, percent: percentOf(year.share) })}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3.5 text-muted text-xs md:text-[13px]">
        {joinSentences(
          locale,
          labels.note,
          latestDay ? fillTemplate(labels.partialYear, { year: last.year, date: latestDay }) : null,
        )}
      </p>
    </div>
  );
}
