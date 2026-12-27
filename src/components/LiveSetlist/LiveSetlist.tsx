import Link from 'next/link';
import { Fragment } from 'react';

import { ClearChoiceLink } from '@/components/ClearChoiceLink/ClearChoiceLink';
import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TalentAvatar } from '@/components/TalentAvatar/TalentAvatar';
import { SECTION_HEADING } from '@/components/ui/type-scale';
import type { LivePhase } from '@/domain/live/live';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface SetlistSong {
  title: string;
  /** Its own page, when it has one. */
  href: string | null;
  /** A medley's title in pieces, so that each song it names can be a link (#505). */
  parts?: readonly { text: string; href: string | null }[];
  /** Null in a partial setlist. */
  number: number | null;
  /** `unknown` when no source says. Left out when it was only the artist of a solo live. */
  performers?: 'all' | 'unknown' | readonly LivePerson[];
  /** At a solo live: the artist wasn't in it, so `performers` aren't "with" anyone. */
  isWithoutArtist?: boolean;
}

export interface SetlistShow {
  index: number;
  name: string | null;
  songs: readonly SetlistSong[];
  encore: readonly SetlistSong[];
}

export interface LiveSetlistProps {
  /** Before it's over there is no setlist to confirm, so it says when it comes. */
  phase: LivePhase;
  /** Null when we have none: `wasChecked` says whether anyone has looked. */
  setlist: {
    isPartial: boolean;
    shows: readonly SetlistShow[];
    songCount: number;
    allCount: number;
    /** False when a song may be missing, or a song's singers: counts then say so. */
    isCertain: boolean;
    /** Every show, for the tabs. Empty when there was only one. */
    tabs: readonly { label: string; href: string; active: boolean }[];
  } | null;
  /** Someone looked for a setlist after the live and found none. Time alone never sets it. */
  wasChecked: boolean;
  /** Whose songs these are, when someone is chosen. */
  chosen: { person: Extract<LivePerson, { id: string }>; clearHref: string } | null;
  /** Two columns, and only the guests named. */
  isSolo: boolean;
  /** A song by everyone was sung without the guests, so the row says so. */
  hasGuests: boolean;
  labels: Dictionary['lives']['detail']['setlist'];
}

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';
const AVATARS = 5;
const HEADING_ID = 'live-setlist';

/** The songs of a live, by show, or only the ones someone sang (#504). */
export function LiveSetlist({
  phase,
  setlist,
  wasChecked,
  chosen,
  isSolo,
  hasGuests,
  labels,
}: LiveSetlistProps) {
  const everyone = hasGuests ? labels.everyoneButGuests : labels.everyone;
  return (
    <section aria-labelledby={HEADING_ID} className="mt-11 md:mt-16" data-testid="live-setlist">
      {/* Takes focus once the × has taken the chosen person, and itself, away. */}
      <h2 id={HEADING_ID} tabIndex={-1} className={cn(SECTION_HEADING, FOCUS)}>
        {labels.heading}
      </h2>
      {setlist === null ? (
        <p className="mt-3 text-muted" data-testid="live-setlist-unknown">
          {phase !== 'past' ? labels[phase] : wasChecked ? labels.unknown : labels.unchecked}
        </p>
      ) : (
        <>
          {chosen ? (
            <Chosen chosen={chosen} setlist={setlist} hasGuests={hasGuests} labels={labels} />
          ) : null}
          {setlist.tabs.length > 0 ? (
            <nav
              aria-label={labels.showsAria}
              className="mt-2 flex flex-wrap gap-x-5 md:mt-[18px] md:gap-x-7"
            >
              {setlist.tabs.map((tab) => (
                <Link
                  key={tab.href}
                  href={tab.href}
                  scroll={false}
                  aria-current={tab.active ? 'true' : undefined}
                  className={cn(
                    'focus-box inline-flex hover:text-accent',
                    tab.active && 'text-accent underline decoration-1 underline-offset-8',
                  )}
                >
                  {tab.label}
                  {tab.active ? <span className="sr-only"> — {labels.selectedHint}</span> : null}
                  <LinkPendingRing />
                </Link>
              ))}
            </nav>
          ) : null}
          {setlist.isPartial ? (
            <p className="mt-5 rounded-r-md border-accent border-l-[3px] bg-white/5 px-4 py-3 text-[15px]">
              {labels.partial}
            </p>
          ) : null}
          {chosen && setlist.songCount === 0 ? (
            <p className="mt-5" data-testid="live-setlist-none">
              {fillTemplate(labels.none, { name: chosen.person.name })}
            </p>
          ) : null}
          {setlist.shows.map((show) => (
            <div
              key={show.index}
              // A show with a name has a heading, which brings its own space.
              className={cn(!show.name && 'mt-5')}
              data-testid={`live-show-${show.index + 1}`}
            >
              {show.name && show.songs.length > 0 ? <ShowHeading>{show.name}</ShowHeading> : null}
              <Songs songs={show.songs} isSolo={isSolo} everyone={everyone} labels={labels} />
              {show.encore.length > 0 ? (
                <>
                  <ShowHeading>
                    {show.name ? fillTemplate(labels.encoreOf, { show: show.name }) : labels.encore}
                  </ShowHeading>
                  <Songs
                    songs={show.encore}
                    isEncore
                    isSolo={isSolo}
                    everyone={everyone}
                    labels={labels}
                  />
                </>
              ) : null}
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function Chosen({
  chosen: { person, clearHref },
  setlist,
  hasGuests,
  labels,
}: {
  chosen: NonNullable<LiveSetlistProps['chosen']>;
  setlist: NonNullable<LiveSetlistProps['setlist']>;
  hasGuests: boolean;
  labels: LiveSetlistProps['labels'];
}) {
  // The number is set large: `[…]` marks it in the dictionary.
  const [one, other] = setlist.isCertain
    ? [labels.sangOne, labels.sangOther]
    : [labels.knownOne, labels.knownOther];
  const [before, figure, after] = fillTemplate(setlist.songCount === 1 ? one : other, {
    count: setlist.songCount,
  }).split(/[[\]]/);
  // 「曲」, or the first word after the number.
  const unit = after.match(/^\s?\S+/)?.[0] ?? '';
  return (
    <div
      className="mt-[18px] flex flex-wrap items-center gap-x-4 gap-y-1 font-light text-[17px] leading-normal md:text-xl"
      data-testid="live-setlist-chosen"
    >
      <TalentAvatar picture={person.picture} color={person.color} />
      <p className="min-w-0 flex-1">
        <Link
          href={person.href}
          className={`relative -my-2 inline-block py-2 text-accent underline decoration-1 underline-offset-4 ${FOCUS}`}
        >
          {person.name}
        </Link>
        {before}
        <span className="whitespace-nowrap">
          <span className="text-[34px] tracking-[-0.02em]">{figure}</span>
          {unit}
        </span>
        {after.slice(unit.length)}
        {setlist.allCount > 0 ? (
          <span className="text-muted text-sm max-md:block">
            {fillTemplate(hasGuests ? labels.ofAllButGuests : labels.ofAll, {
              count: setlist.allCount,
            })}
          </span>
        ) : null}
      </p>
      <ClearChoiceLink
        href={clearHref}
        label={fillTemplate(labels.clearOf, { name: person.name })}
        focusId={HEADING_ID}
        data-testid="live-setlist-clear"
      />
    </div>
  );
}

function ShowHeading({ children }: { children: string }) {
  return (
    <h3 className="mt-7 mb-1.5 font-light text-[22px] tracking-[-0.01em] md:mt-9">{children}</h3>
  );
}

function Songs({
  songs,
  isEncore = false,
  isSolo,
  everyone,
  labels,
}: {
  songs: readonly SetlistSong[];
  isEncore?: boolean;
  isSolo: boolean;
  everyone: string;
  labels: LiveSetlistProps['labels'];
}) {
  if (songs.length === 0) return null;
  const numberOf = ({ number }: SetlistSong) =>
    number === null
      ? '–'
      : isEncore
        ? fillTemplate(labels.encoreNumber, { number })
        : String(number);
  // Our own numbers are in the text, since a filtered list keeps the original ones.
  return (
    <ul className={cn(isSolo && 'gap-14 md:columns-2')}>
      {songs.map((song, index) => (
        <li
          // A song can be sung twice in one show.
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is positional.
          key={index}
          className={cn(
            'grid min-h-14 break-inside-avoid grid-cols-[34px_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 border-line border-t py-[11px] md:gap-x-4',
            isSolo
              ? 'md:grid-cols-[44px_minmax(0,1fr)_auto]'
              : 'md:grid-cols-[44px_minmax(0,1fr)_minmax(0,44%)]',
          )}
        >
          <span className="font-light text-lg text-muted tabular-nums">{numberOf(song)}</span>
          <span className="text-[17px] leading-[1.45] [overflow-wrap:anywhere]">
            {(song.parts ?? [{ text: song.title, href: song.href }]).map(({ text, href }, at) =>
              href ? (
                <Link
                  // biome-ignore lint/suspicious/noArrayIndexKey: the parts are positional.
                  key={at}
                  href={href}
                  className={`relative -my-2 inline-block py-2 decoration-1 underline-offset-4 hover:text-accent hover:underline ${FOCUS}`}
                >
                  {text}
                </Link>
              ) : (
                text
              ),
            )}
          </span>
          <Singers song={song} isSolo={isSolo} everyone={everyone} labels={labels} />
        </li>
      ))}
    </ul>
  );
}

function Singers({
  song: { performers, isWithoutArtist },
  isSolo,
  everyone,
  labels,
}: {
  song: SetlistSong;
  isSolo: boolean;
  everyone: string;
  labels: LiveSetlistProps['labels'];
}) {
  if (performers === undefined) return null;
  const place = 'text-muted text-sm leading-[1.4] max-md:col-start-2';
  if (performers === 'all') return <span className={place}>{everyone}</span>;
  if (performers === 'unknown') return <span className={place}>{labels.singersUnknown}</span>;
  const names = <Names people={performers} join={labels.nameJoin} />;
  if (isSolo && isWithoutArtist) return <span className={place}>{names}</span>;
  if (isSolo) {
    const [before, after] = labels.with.split('{names}');
    return (
      <span className={place}>
        {before}
        {names}
        {after}
      </span>
    );
  }
  return (
    <span className={cn(place, 'flex items-center gap-2.5')}>
      <span className="flex shrink-0">
        {performers
          .filter((person) => person.id !== null)
          .slice(0, AVATARS)
          .map((person, index) => (
            <span key={person.id} className={cn(index > 0 && '-ml-2')}>
              <TalentAvatar picture={person.picture} color={person.color} size="sm" />
            </span>
          ))}
      </span>
      <span className="min-w-0">{names}</span>
    </span>
  );
}

/** Someone in the roster links to their page. Anyone else is a name. */
function Names({ people, join }: { people: readonly LivePerson[]; join: string }) {
  return people.map((person, index) => (
    <Fragment key={person.name}>
      {index > 0 ? join : null}
      {person.id === null ? (
        person.name
      ) : (
        <Link
          href={person.href}
          className={`decoration-1 underline-offset-4 hover:text-accent hover:underline ${FOCUS}`}
        >
          {person.name}
        </Link>
      )}
    </Fragment>
  ));
}
