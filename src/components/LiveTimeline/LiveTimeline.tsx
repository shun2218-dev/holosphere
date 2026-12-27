import Link from 'next/link';
import type { ReactNode } from 'react';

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

export interface LiveRowItem {
  slug: string;
  href: string;
  title: string;
  /** A fes. shows a wall of faces instead of a row. */
  isFes: boolean;
  /** 「08.23–24」 */
  date: string;
  /** The first day, `YYYY-MM-DD`. */
  startDate: string;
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

/** Over the faces too (`z-10`), so a tap anywhere in the row opens the live. */
const TITLE_LINK =
  'after:absolute after:inset-0 after:z-10 group-hover:underline decoration-1 underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-focus';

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
              year={yearOf(live) === yearOf(upcoming[index - 1]) ? undefined : yearOf(live)}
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

const yearOf = (live: LiveRowItem | undefined) => live?.startDate.slice(0, 4);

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

function Item(props: RowProps) {
  const { live } = props;
  return (
    <li data-testid={`live-${live.slug}`}>
      {live.isFes && faces(live).length > 0 ? <FesRow {...props} /> : <Row {...props} />}
    </li>
  );
}

interface RowProps {
  live: LiveRowItem;
  /** Over the date, when the heading doesn't say it. */
  year?: string;
  labels: LiveTimelineLabels;
}

function Row({ live, year, labels }: RowProps) {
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
        live={live}
        year={year}
        className="col-span-full text-[15px] md:col-span-1 md:text-xl"
      />
      <div className="min-w-0">
        <h3 className="text-[17px] leading-[1.45] [overflow-wrap:anywhere] md:text-xl">
          <Link href={live.href} className={TITLE_LINK}>
            {live.title}
          </Link>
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

function FesRow({ live, year, labels }: RowProps) {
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
        <LiveDate live={live} year={year} className="text-[15px] md:text-xl" />
        <div className="min-w-0">
          <h3 className="font-light text-2xl leading-[1.3] tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[32px]">
            <Link href={live.href} className={TITLE_LINK}>
              {live.title}
            </Link>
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

function LiveDate({
  live,
  year,
  className,
}: Pick<RowProps, 'live' | 'year'> & { className: string }) {
  return (
    <time dateTime={live.startDate} className={cn('font-light tabular-nums', className)}>
      {year ? (
        <span className="text-[13px] text-muted max-md:mr-2 md:block md:leading-tight">
          {year}{' '}
        </span>
      ) : null}
      {live.date}
    </time>
  );
}

function Place({ live, labels }: Omit<RowProps, 'year'>) {
  return (
    <p className="mt-0.5 text-muted text-sm">
      {live.venue ?? labels.venueUnknown}
      {live.stageCount && live.stageCount > 1
        ? `${labels.placeJoin}${fillTemplate(labels.stages, { count: live.stageCount })}`
        : null}
    </p>
  );
}

/** The names behind the faces, for screen readers. */
function Cast({ live, labels }: Omit<RowProps, 'year'>) {
  if (live.people.length === 0) return null;
  const names = live.people.map(({ name }) => name).join(labels.nameJoin);
  return <p className="sr-only">{fillTemplate(labels.cast, { names })}</p>;
}

const faces = (live: LiveRowItem) => live.people.filter((person) => person.id !== null);

const plural = (count: number, one: string, other: string) =>
  count === 1 ? one : fillTemplate(other, { count });
