import type { LiveCalendarProps } from '@/components/LiveCalendar/LiveCalendar';
import type { LiveRowItem } from '@/components/LiveTimeline/LiveTimeline';
import type { Live } from '@/domain/live/live';
import { type CalendarMonth, calendarYears } from '@/domain/live/live-calendar';
import { longLiveDate } from '@/domain/live/live-date';
import { type LiveListChoice, livesPath } from '@/domain/live/live-url';
import { talentNameColor } from '@/domain/talent/talent-theme';
import type { Locale } from '@/i18n/config';

/** A live of this many or more is in the site's colour, not the first one's. Guests don't count. */
const MANY = 4;

interface CalendarInput {
  year: number;
  months: readonly CalendarMonth[];
  /** Every live the filters leave, in any year. */
  matching: readonly Live[];
  choice: LiveListChoice;
  /** `YYYY-MM-DD`, in Japan. */
  today: string;
  locale: Locale;
  /** Between the dates that are read out: 「、」 or ", ". */
  nameJoin: string;
  /** What the list shows of a live. */
  toRow: (live: Live) => LiveRowItem;
}

/** Turns a year of lives into what {@link LiveCalendarProps} shows. */
export function calendarView({
  year,
  months,
  matching,
  choice,
  today,
  locale,
  nameJoin,
  toRow,
}: CalendarInput): Pick<LiveCalendarProps, 'year' | 'previous' | 'next' | 'months'> {
  const years = calendarYears(matching);
  const linkTo = (to: number | undefined) =>
    to === undefined ? null : { year: to, href: livesPath(locale, { ...choice, year: to }) };
  const monthName = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  return {
    year,
    previous: linkTo(years.findLast((other) => other < year)),
    next: linkTo(years.find((other) => other > year)),
    months: months.map(({ month, firstWeekday, dayCount, lives }) => ({
      month,
      name: monthName.format(new Date(`${month}-01T00:00:00Z`)),
      firstWeekday,
      dayCount,
      isPast: month < today.slice(0, 7),
      lives: lives.map(({ live, days }) => {
        const { slug, href, title, people } = toRow(live);
        // Whose live it is, even when the first face is a guest the list is filtered by.
        const artist = people.find(({ id }) => id !== null && id === live.performers[0]);
        const isMany = (live.performerCount ?? live.performers.length) >= MANY;
        const face = people.find((person) => person.id !== null);
        return {
          slug,
          href,
          title,
          days: days.map(shortDays).join(', '),
          fullDays: days.map((run) => longLiveDate(run, locale)).join(nameJoin),
          runs: days.map(({ startDate, endDate }) => ({
            from: Number(dayOf(startDate)),
            to: Number(dayOf(endDate)),
          })),
          color: artist?.id && !isMany ? talentNameColor(artist.color) : null,
          picture: face?.picture,
        };
      }),
    })),
  };
}

const dayOf = (date: string) => date.slice(8);

/** 「09」 or 「09–10」: the month is over it. */
function shortDays({ startDate, endDate }: { startDate: string; endDate: string }): string {
  return startDate === endDate ? dayOf(startDate) : `${dayOf(startDate)}–${dayOf(endDate)}`;
}
