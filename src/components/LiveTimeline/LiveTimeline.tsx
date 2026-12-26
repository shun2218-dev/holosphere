import Link from 'next/link';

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
  | 'yearCountOne'
  | 'yearCountOther'
  | 'performersOne'
  | 'performersOther'
  | 'moreOne'
  | 'moreOther'
  | 'cast'
  | 'stages'
  | 'venueUnknown'
  | 'nameJoin'
  | 'empty'
  | 'clearAll'
>;

export interface LiveTimelineProps {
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
 * Past lives, newest first under their years (#503). The whole row opens the live's
 * page: the title's link covers it.
 *
 * The faces are decoration, so the names are written out for screen readers. When the
 * names haven't been confirmed there are no faces, only how many people there were.
 */
export function LiveTimeline({ years, clearHref, labels }: LiveTimelineProps) {
  if (years.length === 0) {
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
      {years.map(({ year, lives }) => (
        <section key={year} aria-labelledby={`lives-${year}`} className="mt-9 md:mt-[52px]">
          <h2
            id={`lives-${year}`}
            className="mb-1.5 flex items-baseline gap-3.5 font-light text-[34px] leading-[1.7] tracking-[-0.03em] md:mb-2.5 md:text-[44px]"
          >
            {year}{' '}
            <span className="text-[15px] text-muted tracking-normal">
              {plural(lives.length, labels.yearCountOne, labels.yearCountOther)}
            </span>
          </h2>
          <ul>
            {lives.map((live) => (
              <li key={live.slug} data-testid={`live-${live.slug}`}>
                {live.isFes && faces(live).length > 0 ? (
                  <FesRow live={live} labels={labels} />
                ) : (
                  <Row live={live} labels={labels} />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface RowProps {
  live: LiveRowItem;
  labels: LiveTimelineLabels;
}

function Row({ live, labels }: RowProps) {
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
      <LiveDate live={live} className="col-span-full text-[15px] md:col-span-1 md:text-xl" />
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

function FesRow({ live, labels }: RowProps) {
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
        <LiveDate live={live} className="text-[15px] md:text-xl" />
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

function LiveDate({ live, className }: { live: LiveRowItem; className: string }) {
  return (
    <time dateTime={live.startDate} className={cn('font-light tabular-nums', className)}>
      {live.date}
    </time>
  );
}

function Place({ live, labels }: RowProps) {
  return (
    <p className="mt-0.5 text-muted text-sm">
      {live.venue ?? labels.venueUnknown}
      {live.stageCount && live.stageCount > 1
        ? ` · ${fillTemplate(labels.stages, { count: live.stageCount })}`
        : null}
    </p>
  );
}

/** The names behind the faces, for screen readers. */
function Cast({ live, labels }: RowProps) {
  if (live.people.length === 0) return null;
  const names = live.people.map(({ name }) => name).join(labels.nameJoin);
  return <p className="sr-only">{fillTemplate(labels.cast, { names })}</p>;
}

const faces = (live: LiveRowItem) => live.people.filter((person) => person.id !== null);

const plural = (count: number, one: string, other: string) =>
  count === 1 ? one : fillTemplate(other, { count });
