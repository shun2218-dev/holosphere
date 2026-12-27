import Link from 'next/link';
import { Fragment } from 'react';

import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TalentAvatar } from '@/components/TalentAvatar/TalentAvatar';
import { SECTION_HEADING } from '@/components/ui/type-scale';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface ScheduleStop {
  /** The first day there, `YYYY-MM-DD`. */
  startDate: string;
  /** 「07.12」, or 「09.08–09」 for more than one day. */
  date: string;
  /** 「土」, or 「火–水」. */
  weekday: string;
  city: string;
  venue: string;
  /** The convention it was part of. */
  event?: string;
  guests: readonly LivePerson[];
}

export interface LiveScheduleProps {
  /** In the order of their dates. */
  stops: readonly ScheduleStop[];
  /** Every show, which is more than the stops when one had two. */
  showCount: number;
  labels: Dictionary['lives']['detail']['schedule'];
}

/**
 * Where a live went when it had more than one city (#510): a row for each city, with its day, venue and guests. The
 * year is over the first date, and over the first one of the next year.
 */
export function LiveSchedule({ stops, showCount, labels }: LiveScheduleProps) {
  return (
    <section aria-labelledby="live-schedule" className="mt-11 md:mt-16" data-testid="live-schedule">
      <h2 id="live-schedule" className={SECTION_HEADING}>
        {labels.heading}{' '}
        <span className="text-[0.45em] text-muted tracking-normal">
          {showCount === 1
            ? labels.countOne
            : fillTemplate(labels.countOther, { count: showCount })}
        </span>
      </h2>
      <ul className="mt-5">
        {stops.map((stop, index) => {
          const year = stop.startDate.slice(0, 4);
          const isNewYear = year !== stops[index - 1]?.startDate.slice(0, 4);
          return (
            <li
              key={stop.startDate}
              className={cn(
                'grid min-h-[76px] grid-cols-[76px_minmax(0,1fr)] items-start gap-x-4 gap-y-1.5 border-line border-t py-3.5 md:items-center md:gap-x-6',
                stop.guests.length > 0
                  ? 'md:grid-cols-[130px_minmax(0,1fr)_minmax(0,42%)]'
                  : 'md:grid-cols-[130px_minmax(0,1fr)]',
              )}
            >
              <time
                dateTime={stop.startDate}
                className="font-light text-base tabular-nums md:text-xl"
              >
                {isNewYear ? (
                  <span className="block text-[13px] text-muted leading-tight">{year} </span>
                ) : null}
                {stop.date}{' '}
                <span className="text-[13px] text-muted md:text-sm">{stop.weekday}</span>
              </time>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <h3 className="text-[17px] leading-[1.45] md:text-xl">{stop.city}</h3>
                <p className="mt-0.5 text-muted text-sm">
                  {stop.venue}
                  {stop.event ? `${labels.placeJoin}${stop.event}` : null}
                </p>
              </div>
              {stop.guests.length > 0 ? <Guests guests={stop.guests} labels={labels} /> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Guests({
  guests,
  labels,
}: Pick<ScheduleStop, 'guests'> & Pick<LiveScheduleProps, 'labels'>) {
  const withFace = guests.filter((guest) => guest.id !== null);
  return (
    // The names go under the avatars when less than 45% of the row is left for them.
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 max-md:col-start-2">
      {withFace.length > 0 ? (
        <span className="flex min-w-0 flex-wrap pl-2">
          {withFace.map((guest) => (
            <span key={guest.id} className="-ml-2 size-10">
              <TalentAvatar picture={guest.picture} color={guest.color} size="fill" />
            </span>
          ))}
        </span>
      ) : null}
      <p className="min-w-0 flex-[1_1_45%] text-muted text-sm leading-[1.4]">
        <span className="sr-only">{labels.guests} </span>
        {guests.map((guest, index) => (
          <Fragment key={guest.name}>
            {index > 0 ? labels.nameJoin : null}
            {guest.id === null ? (
              guest.name
            ) : (
              <Link
                href={guest.href}
                className="relative -my-2 inline-block py-2 underline decoration-1 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
              >
                {guest.name}
              </Link>
            )}
          </Fragment>
        ))}
      </p>
    </div>
  );
}
