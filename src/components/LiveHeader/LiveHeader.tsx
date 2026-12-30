import Link from 'next/link';
import type { ReactNode } from 'react';

import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TalentAvatar } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

export interface LiveHeaderProps {
  title: string;
  /** 「2025年3月8日〜9日」 */
  date: string;
  /** The first day, `YYYY-MM-DD`. */
  startDate: string;
  /** 「本日開催」 after the date. A node, because it waits for the request (#660). */
  mark?: ReactNode;
  venue: string | null;
  /** Only at a solo live: their picture is beside the title, in their page's colours. */
  artist?: LivePerson;
  guests: readonly LivePerson[];
  siteUrl: string | null;
  labels: Dictionary['lives']['detail']['header'];
}

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';
/** The padding makes it 44px high to tap, and the margin keeps the line where it is. */
const LINK = `relative -my-2.5 inline-block py-2.5 underline decoration-1 underline-offset-4 hover:text-accent ${FOCUS}`;

/** What a live was: its title, day, venue, guests and own website (#504). */
export function LiveHeader({
  title,
  date,
  startDate,
  mark,
  venue,
  artist,
  guests,
  siteUrl,
  labels,
}: LiveHeaderProps) {
  const withPicture = artist !== undefined && artist.id !== null;
  return (
    <header
      className={cn(
        'mt-3.5 grid gap-5 md:gap-12',
        withPicture && 'md:grid-cols-[minmax(0,1fr)_280px] md:items-end',
      )}
      data-testid="live-header"
    >
      <div className="min-w-0">
        <h1 className="font-light text-[34px] leading-[1.2] tracking-[-0.03em] [overflow-wrap:anywhere] md:text-[56px]">
          {title}
        </h1>
        {artist ? (
          <p className="mt-3.5 text-accent text-lg">
            <PersonName person={artist} />
          </p>
        ) : null}
        <dl className="mt-5 grid grid-cols-[72px_minmax(0,1fr)] gap-2 text-[15px] md:mt-[30px] md:flex md:flex-wrap md:gap-x-11 md:gap-y-4 md:text-[17px]">
          <Fact term={labels.date}>
            <time dateTime={startDate}>{date}</time>
            {mark}
          </Fact>
          <Fact term={labels.venue}>{venue ?? labels.venueUnknown}</Fact>
          {guests.length > 0 ? (
            <Fact term={labels.guests}>
              {guests.map((guest, index) => (
                <span key={guest.name}>
                  {index > 0 ? labels.nameJoin : null}
                  <PersonName person={guest} />
                </span>
              ))}
            </Fact>
          ) : null}
          {siteUrl ? (
            <Fact term={labels.official}>
              <a href={siteUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
                {labels.site}
                <Icon name="arrow-up-right" className="ml-1 inline" />
                <span className="sr-only">{labels.newTab}</span>
              </a>
            </Fact>
          ) : null}
        </dl>
      </div>
      {withPicture ? (
        <div className="-order-1 md:order-none">
          {/* A square on a phone, so the title is still on the first screen. */}
          <div className="relative aspect-square overflow-hidden md:hidden">
            <TalentAvatar picture={artist.picture} color={artist.color} size="tile" />
          </div>
          <div className="max-md:hidden">
            <TalentAvatar picture={artist.picture} color={artist.color} size="tile" />
          </div>
        </div>
      ) : null}
    </header>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="max-md:contents">
      <dt className="text-[13px] text-muted max-md:pt-0.5">{term}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** Someone in the roster links to their page. Anyone else is a name. */
function PersonName({ person }: { person: LivePerson }) {
  if (person.id === null) return person.name;
  return (
    <Link href={person.href} className={LINK}>
      {person.name}
    </Link>
  );
}
