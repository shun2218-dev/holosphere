import Link from 'next/link';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/Badge';
import { cn } from '@/utils/cn';

/** What one live's row needs, wherever it is listed: `/lives`, a talent's page, a song's. */
export interface LiveRowData {
  slug: string;
  href: string;
  title: string;
  /** 「08.23–24」 */
  date: string;
  /** The first of those days, `YYYY-MM-DD`. */
  startDate: string;
  /** 「本日開催」, on a day with a show (#660). */
  mark?: string | null;
}

/** The type of a row's title and its date. */
export const LIVE_ROW_TITLE = 'text-[17px] leading-[1.45] [overflow-wrap:anywhere] md:text-xl';
export const LIVE_ROW_DATE = 'text-[15px] md:text-xl';

/**
 * The title, which opens the live from anywhere in the row (the row must be `relative
 * isolate`). It is over faces too (`z-10`); a link of its own in the row goes above it.
 */
export function LiveTitleLink({ href, title }: Pick<LiveRowData, 'href' | 'title'>) {
  return (
    <Link
      href={href}
      className="decoration-1 underline-offset-4 after:absolute after:inset-0 after:z-10 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-focus group-hover:underline"
    >
      {title}
    </Link>
  );
}

/**
 * The days, with the year over them (before them on a phone) when there is one. The mark
 * goes under them, and after them on a phone.
 */
export function LiveDate({
  startDate,
  date,
  mark,
  year,
  className,
}: Pick<LiveRowData, 'startDate' | 'date' | 'mark'> & { year?: string; className: string }) {
  return (
    <div className={className}>
      <time dateTime={startDate} className="font-light tabular-nums md:block">
        {year ? (
          <span className="text-[13px] text-muted max-md:mr-2 md:block md:leading-tight">
            {year}{' '}
          </span>
        ) : null}
        {date}
      </time>
      {mark ? <TodayMark className="md:mt-1">{mark}</TodayMark> : null}
    </div>
  );
}

/**
 * 「本日開催」 after a date: in words, so that nobody needs the colour (#660). As with the
 * badge of {@link LiveRow}, the gap is all in the space, which goes away at a line's end.
 */
export function TodayMark({ className, children }: { className?: string; children: string }) {
  return (
    <>
      <span className="[word-spacing:6px]"> </span>
      <Badge
        tone="accent"
        className={cn('whitespace-nowrap align-[1px]', className)}
        data-testid="today-mark"
      >
        {children}
      </Badge>
    </>
  );
}

export function LivePlace({ children }: { children: ReactNode }) {
  return <p className="mt-0.5 text-muted text-sm">{children}</p>;
}

/** The year of the row at `index`, only where it isn't the one above's. */
export function yearIfNew(
  rows: readonly Pick<LiveRowData, 'startDate'>[],
  index: number,
): string | undefined {
  const yearOf = (row: Pick<LiveRowData, 'startDate'> | undefined) => row?.startDate.slice(0, 4);
  const year = yearOf(rows[index]);
  return year === yearOf(rows[index - 1]) ? undefined : year;
}

export interface LiveRowProps {
  live: LiveRowData;
  year?: string;
  /** Under the title: the venue, or the cities or stages. */
  place?: string | null;
  /** 「ゲスト」, 「メドレー」 */
  badge?: string | null;
  /** The title's level, under the list's heading. */
  heading: 'h3' | 'h4';
  children?: ReactNode;
}

/** A live in a list without faces: a talent's lives, or the lives a song was sung at (#505). */
export function LiveRow({ live, year, place, badge, heading: Heading, children }: LiveRowProps) {
  return (
    <li data-testid={`live-${live.slug}`}>
      <article className="group relative isolate grid items-center gap-x-6 gap-y-0.5 border-line border-t py-3.5 md:grid-cols-[124px_minmax(0,1fr)]">
        <LiveDate
          startDate={live.startDate}
          date={live.date}
          mark={live.mark}
          year={year}
          className={LIVE_ROW_DATE}
        />
        <div className="min-w-0">
          <Heading className={LIVE_ROW_TITLE}>
            <LiveTitleLink href={live.href} title={live.title} />
            {badge ? (
              <>
                {/* The gap is all in the space, which goes away at a line's end: a badge on a
                    line of its own starts at the edge, and no margin sticks out of the row. */}
                <span className="[word-spacing:4px]"> </span>
                <Badge tone="plain" className="whitespace-nowrap align-[2px]">
                  {badge}
                </Badge>
              </>
            ) : null}
          </Heading>
          {place ? <LivePlace>{place}</LivePlace> : null}
          {children}
        </div>
      </article>
    </li>
  );
}
