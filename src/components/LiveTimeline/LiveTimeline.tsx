import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  LIVE_ROW_DATE,
  LIVE_ROW_TITLE,
  LiveDate,
  LivePlace,
  type LiveRowData,
  LiveTitleLink,
  yearIfNew,
} from '@/components/LiveRow/LiveRow';
import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { MORE_BUTTON } from '@/components/ui/type-scale';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/** Someone on stage. Without an id, they aren't in the roster: only a name. */
export type LivePerson =
  | { id: null; name: string }
  | {
      id: string;
      /** In the page's language. */
      name: string;
      /** Their colour (hex). */
      color: string;
      picture?: TalentAvatarProps['picture'];
      href: string;
    };

export interface LiveRowItem extends LiveRowData {
  /** A fes. shows a wall of faces instead of a row. */
  isFes: boolean;
  venue: string | null;
  stageCount?: number;
  /** Everyone who is named, in the order to show them. */
  people: readonly LivePerson[];
  /** How many were on stage, which can be more than are named. */
  headCount: number;
}

export type LiveTimelineLabels = Pick<
  Dictionary['lives'],
  | 'upcoming'
  | 'yearCountOne'
  | 'yearCountOther'
  | 'performersOne'
  | 'performersOther'
  | 'moreOne'
  | 'moreOther'
  | 'cast'
  | 'stages'
  | 'placeJoin'
  | 'venueUnknown'
  | 'nameJoin'
  | 'empty'
  | 'clearAll'
>;

export interface LiveTimelineProps {
  /** The ones still to come, soonest first. */
  upcoming: readonly LiveRowItem[];
  /** The past ones, newest first. */
  years: readonly { year: string; lives: readonly LiveRowItem[] }[];
  /** The whole list, for when the filters leave nothing. */
  clearHref: string;
  labels: LiveTimelineLabels;
}

/** Faces in a row, and on a fes.'s wall (a phone shows the first {@link WALL_PHONE}). */
const ROW_FACES = 4;
const WALL_FACES = 12;
const WALL_PHONE = 6;

/**
 * The lives still to come, soonest first (#511), then the past ones, newest first under
 * their years (#503). The whole row opens the live's page: the title's link covers it.
 *
 * The faces are decoration, so the names are written out for screen readers. When the
 * names haven't been confirmed there are no faces, only how many people there were.
 */
export function LiveTimeline({ upcoming, years, clearHref, labels }: LiveTimelineProps) {
  if (upcoming.length + years.length === 0) {
    return (
      <div className="mt-9" data-testid="lives-empty">
        <p>{labels.empty}</p>
        <Link href={clearHref} className={MORE_BUTTON}>
          {labels.clearAll}
        </Link>
      </div>
    );
  }
  return (
    <div data-testid="live-timeline">
      {upcoming.length > 0 ? (
        <Section
          id="lives-upcoming"
          heading={labels.upcoming}
          count={upcoming.length}
          labels={labels}
        >
          {upcoming.map((live, index) => (
            <Item
              key={live.slug}
              live={live}
              // The heading has no year, so the rows say it where it changes.
              year={yearIfNew(upcoming, index)}
              labels={labels}
            />
          ))}
        </Section>
      ) : null}
      {years.map(({ year, lives }) => (
        <Section
          key={year}
          id={`lives-${year}`}
          heading={year}
          count={lives.length}
          labels={labels}
        >
          {lives.map((live) => (
            <Item key={live.slug} live={live} labels={labels} />
          ))}
        </Section>
      ))}
    </div>
  );
}

interface SectionProps {
  id: string;
  heading: string;
  count: number;
  labels: LiveTimelineLabels;
  children: ReactNode;
}

function Section({ id, heading, count, labels, children }: SectionProps) {
  return (
    <section aria-labelledby={id} className="mt-9 md:mt-[52px]">
      <h2
        id={id}
        className="mb-1.5 flex items-baseline gap-3.5 font-light text-[34px] leading-[1.7] tracking-[-0.03em] md:mb-2.5 md:text-[44px]"
      >
        {heading}{' '}
        <span className="text-[15px] text-muted tracking-normal">
          {plural(count, labels.yearCountOne, labels.yearCountOther)}
        </span>
      </h2>
      <ul>{children}</ul>
    </section>
  );
}

function Item(props: LiveFaceRowProps) {
  const { live } = props;
  return (
    <li data-testid={`live-${live.slug}`}>
      {live.isFes && faces(live).length > 0 ? <FesRow {...props} /> : <LiveFaceRow {...props} />}
    </li>
  );
}

export interface LiveFaceRowProps {
  live: LiveRowItem;
  /** Over the date, when the heading doesn't say it. */
  year?: string;
  labels: Pick<
    LiveTimelineLabels,
    | 'performersOne'
    | 'performersOther'
    | 'moreOne'
    | 'moreOther'
    | 'cast'
    | 'stages'
    | 'placeJoin'
    | 'venueUnknown'
    | 'nameJoin'
  >;
}

/** One live with up to four faces, and how many more there are. A branch's page has it too. */
export function LiveFaceRow({ live, year, labels }: LiveFaceRowProps) {
  const shown = faces(live).slice(0, ROW_FACES);
  const rest = live.headCount - shown.length;
  return (
    <article
      className={cn(
        'group relative isolate grid items-center gap-x-3.5 gap-y-0.5 border-line border-t py-3.5 md:grid-cols-[110px_minmax(0,1fr)_auto] md:gap-6',
        // One face fits beside the title on a phone; more go under it.
        live.headCount === 1 && 'grid-cols-[minmax(0,1fr)_auto]',
      )}
    >
      <LiveDate
        startDate={live.startDate}
        date={live.date}
        mark={live.mark}
        year={year}
        className={cn('col-span-full md:col-span-1', LIVE_ROW_DATE)}
      />
      <div className="min-w-0">
        <h3 className={LIVE_ROW_TITLE}>
          <LiveTitleLink href={live.href} title={live.title} />
        </h3>
        <Place live={live} labels={labels} />
        <Cast live={live} labels={labels} />
      </div>
      <div className="flex items-center gap-1 max-md:mt-1.5 max-md:flex-wrap">
        {shown.map((person) => (
          <TalentAvatar
            key={person.id}
            picture={person.picture}
            color={person.color}
            size="square"
          />
        ))}
        {rest > 0 ? (
          <span
            className={cn('whitespace-nowrap text-muted text-sm', shown.length > 0 && 'ml-2.5')}
          >
            {shown.length > 0
              ? plural(rest, labels.moreOne, labels.moreOther)
              : plural(live.headCount, labels.performersOne, labels.performersOther)}
          </span>
        ) : null}
      </div>
    </article>
  );
}

function FesRow({ live, year, labels }: LiveFaceRowProps) {
  return (
    <article className="group relative isolate mt-3.5 mb-6">
      <div className="grid grid-cols-6 gap-1 md:grid-cols-12">
        {faces(live)
          .slice(0, WALL_FACES)
          .map((person, index) => (
            <span key={person.id} className={cn(index >= WALL_PHONE && 'max-md:hidden')}>
              <TalentAvatar picture={person.picture} color={person.color} size="wall" />
            </span>
          ))}
      </div>
      <div className="grid items-baseline gap-x-6 pt-2.5 md:grid-cols-[110px_minmax(0,1fr)_auto] md:pt-3.5">
        <LiveDate
          startDate={live.startDate}
          date={live.date}
          mark={live.mark}
          year={year}
          className={LIVE_ROW_DATE}
        />
        <div className="min-w-0">
          <h3 className="font-light text-2xl leading-[1.3] tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[32px]">
            <LiveTitleLink href={live.href} title={live.title} />
          </h3>
          <Place live={live} labels={labels} />
          <Cast live={live} labels={labels} />
        </div>
        <span className="text-muted text-sm">
          {plural(live.headCount, labels.performersOne, labels.performersOther)}
        </span>
      </div>
    </article>
  );
}

function Place({ live, labels }: Omit<LiveFaceRowProps, 'year'>) {
  return (
    <LivePlace>
      {live.venue ?? labels.venueUnknown}
      {live.stageCount && live.stageCount > 1
        ? `${labels.placeJoin}${fillTemplate(labels.stages, { count: live.stageCount })}`
        : null}
    </LivePlace>
  );
}

/** The names behind the faces, for screen readers. */
function Cast({ live, labels }: Omit<LiveFaceRowProps, 'year'>) {
  if (live.people.length === 0) return null;
  const names = live.people.map(({ name }) => name).join(labels.nameJoin);
  return <p className="sr-only">{fillTemplate(labels.cast, { names })}</p>;
}

const faces = (live: LiveRowItem) => live.people.filter((person) => person.id !== null);

const plural = (count: number, one: string, other: string) =>
  count === 1 ? one : fillTemplate(other, { count });
