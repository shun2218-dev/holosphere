import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface CalendarEntry {
  slug: string;
  href: string;
  title: string;
  /** 「09–10」: its days in this month. */
  days: string;
  /** The same with the year and month, for screen readers. */
  fullDays: string;
  /** The first and last day of the month for each run of days it is on. */
  runs: readonly { from: number; to: number }[];
  /** The artist's colour (hex), or null for the site's: a fes., or many artists. */
  color: string | null;
  /** Whoever the list is filtered by, or the first on the bill. */
  picture?: TalentAvatarProps['picture'];
}

export interface CalendarMonthView {
  /** `YYYY-MM` */
  month: string;
  /** 「2027年1月」, for screen readers. */
  name: string;
  /** The weekday of the 1st, from 0 (Sunday). */
  firstWeekday: number;
  dayCount: number;
  /** The whole month is over. */
  isPast: boolean;
  lives: readonly CalendarEntry[];
}

export interface CalendarYearLink {
  year: number;
  href: string;
}

export interface LiveCalendarProps {
  year: number;
  /** How many lives have a show this year. */
  count: number;
  /** The nearest years with a live. */
  previous: CalendarYearLink | null;
  next: CalendarYearLink | null;
  /** All twelve. */
  months: readonly CalendarMonthView[];
  labels: Pick<Dictionary['lives'], 'yearCountOne' | 'yearCountOther' | 'calendar'>;
}

/** The same in both languages, like the numbers: the page's calendar has no kanji. */
const WEEKDAYS = [
  ['sun', 'S'],
  ['mon', 'M'],
  ['tue', 'T'],
  ['wed', 'W'],
  ['thu', 'T'],
  ['fri', 'F'],
  ['sat', 'S'],
] as const;

const SITE_COLOR = 'var(--hs-accent)';
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

/**
 * A year of lives at a glance on `/lives?view=calendar` (#512). A day with a show is in
 * the artist's colour, and the lives of the month are under it, each linking to its page.
 *
 * The grid is decoration for the list under it, which has the same days in words, so
 * screen readers get only the list. A month without lives is dimmed, and on a phone it
 * is one line. On a PC, its 「予定なし」 is only read out, on purpose (#529): the dimmed grid
 * shows it, and a year can have many such months.
 */
export function LiveCalendar({ year, count, previous, next, months, labels }: LiveCalendarProps) {
  return (
    <section
      aria-labelledby="live-calendar-year"
      className="mt-8 md:mt-[52px]"
      data-testid="live-calendar"
    >
      <div className="grid grid-cols-[1fr_auto_1fr] items-baseline">
        <YearLink to={previous} direction="previous" labels={labels} />
        <h2
          id="live-calendar-year"
          className="col-start-2 flex items-baseline gap-3.5 font-light text-[34px] leading-[1.7] tracking-[-0.03em] md:text-[44px]"
        >
          {year}{' '}
          <span className="text-[15px] text-muted tracking-normal">
            {count === 1 ? labels.yearCountOne : fillTemplate(labels.yearCountOther, { count })}
          </span>
        </h2>
        <YearLink to={next} direction="next" labels={labels} />
      </div>
      <div className="mt-4 grid gap-x-10 gap-y-[26px] sm:grid-cols-2 sm:gap-y-11 md:mt-6 md:grid-cols-3 lg:grid-cols-4">
        {months.map((month) => (
          <Month key={month.month} month={month} labels={labels.calendar} />
        ))}
      </div>
    </section>
  );
}

function YearLink({
  to,
  direction,
  labels,
}: {
  to: CalendarYearLink | null;
  direction: 'previous' | 'next';
  labels: LiveCalendarProps['labels'];
}) {
  if (!to) return null;
  return (
    <Link
      href={to.href}
      // The months change in place, so the page stays where it is.
      scroll={false}
      aria-label={fillTemplate(labels.calendar.yearLink, { year: to.year })}
      data-testid={`live-calendar-${direction}`}
      className={cn(
        'relative inline-flex min-h-11 min-w-11 items-center gap-1.5 font-light text-lg tabular-nums hover:text-accent',
        direction === 'previous'
          ? 'col-start-1 justify-self-start'
          : 'col-start-3 justify-self-end',
        FOCUS,
      )}
    >
      {direction === 'previous' ? <Icon name="arrow-left" /> : null}
      {to.year}
      {direction === 'next' ? <Icon name="arrow-right" /> : null}
      <LinkPendingRing />
    </Link>
  );
}

function Month({
  month,
  labels,
}: {
  month: CalendarMonthView;
  labels: Dictionary['lives']['calendar'];
}) {
  const isEmpty = month.lives.length === 0;
  return (
    <section
      aria-labelledby={`live-month-${month.month}`}
      data-testid={`live-month-${month.month}`}
      className={cn(
        'min-w-0',
        isEmpty && 'max-sm:-my-2 max-sm:flex max-sm:items-baseline max-sm:gap-3',
      )}
    >
      <h3
        id={`live-month-${month.month}`}
        className={cn(
          'font-light text-[30px] leading-[1.2] tracking-[-0.02em]',
          isEmpty ? 'opacity-[.62] sm:mb-2' : 'mb-2',
        )}
      >
        <span aria-hidden="true">{month.month.slice(5)}</span>
        <span className="sr-only">{month.name}</span>
      </h3>
      <Days month={month} isEmpty={isEmpty} />
      {isEmpty ? (
        <p className="text-muted text-sm sm:sr-only">
          {month.isPast ? labels.none : labels.nonePlanned}
        </p>
      ) : (
        <ul>
          {month.lives.map((live) => (
            <Entry key={live.slug} live={live} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Days({ month, isEmpty }: { month: CalendarMonthView; isEmpty: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'grid grid-cols-7 text-center text-base text-muted tabular-nums sm:text-[13px]',
        isEmpty && 'opacity-[.62] max-sm:hidden',
      )}
    >
      {WEEKDAYS.map(([key, letter]) => (
        <span key={key} className="text-xs leading-6 sm:text-[11px] sm:leading-[22px]">
          {letter}
        </span>
      ))}
      {Array.from({ length: month.dayCount }, (_, index) => index + 1).map((day) => {
        const background = dayBackground(month.lives, day);
        return (
          <span
            key={day}
            data-testid={background ? 'live-calendar-day' : undefined}
            className={cn('leading-10 sm:leading-8', background && 'font-medium text-on-accent')}
            style={{
              gridColumnStart: day === 1 ? month.firstWeekday + 1 : undefined,
              background,
            }}
          >
            {day}
          </span>
        );
      })}
    </div>
  );
}

/** Two artists on one day share it, side by side. */
function dayBackground(lives: readonly CalendarEntry[], day: number): string | undefined {
  const colors = [
    ...new Set(
      lives
        .filter(({ runs }) => runs.some(({ from, to }) => from <= day && day <= to))
        .map(({ color }) => color ?? SITE_COLOR),
    ),
  ];
  if (colors.length < 2) return colors[0];
  const stops = colors.map(
    (color, index) =>
      `${color} ${(index * 100) / colors.length}% ${((index + 1) * 100) / colors.length}%`,
  );
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

function Entry({ live }: { live: CalendarEntry }) {
  return (
    <li
      data-testid={`live-${live.slug}`}
      className="group relative isolate mt-3.5 grid grid-cols-[48px_minmax(0,1fr)] items-center gap-x-3 sm:mt-3 sm:grid-cols-[40px_minmax(0,1fr)]"
    >
      <TalentAvatar picture={live.picture} color={live.color ?? SITE_COLOR} size="squareSm" />
      <div className="min-w-0">
        <p className="text-[13px] text-muted tabular-nums">
          <span aria-hidden="true">{live.days}</span>
          <span className="sr-only">{live.fullDays}</span>
        </p>
        <Link
          href={live.href}
          // Over the avatar too, so a tap anywhere in the row opens the live.
          className="text-base leading-[1.4] decoration-1 underline-offset-4 [overflow-wrap:anywhere] after:absolute after:inset-0 after:z-10 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-focus group-hover:underline sm:text-sm"
        >
          {live.title}
        </Link>
      </div>
    </li>
  );
}
