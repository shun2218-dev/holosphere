'use client';

import Link from 'next/link';
import { useState } from 'react';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TalentAvatar } from '@/components/TalentAvatar/TalentAvatar';
import { MORE_BUTTON, SECTION_HEADING } from '@/components/ui/type-scale';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export type CastMember = LivePerson & {
  isGuest: boolean;
  /** Where choosing them goes: the same page with only their songs. */
  chooseHref?: string;
};

export interface LiveCastProps {
  /** The chosen one first, then in the live's order. */
  people: readonly CastMember[];
  /** How many were on stage, which can be more than are named. */
  headCount: number;
  chosenId: string | null;
  /** Whether there is a setlist to narrow. Without one, each face opens their page. */
  canChoose: boolean;
  labels: Dictionary['lives']['detail']['cast'];
}

/** Before 「N人をすべて見る」. */
const SHOWN = 16;
const SHOWN_PHONE = 8;

/**
 * Who was on stage at a live with more than one artist (#504). Choosing someone
 * narrows the setlist under it to the songs they sang.
 */
export function LiveCast({ people, headCount, chosenId, canChoose, labels }: LiveCastProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section aria-labelledby="live-cast" className="mt-11 md:mt-16" data-testid="live-cast">
      <h2 id="live-cast" className={SECTION_HEADING}>
        {labels.heading}{' '}
        <span className="text-[0.45em] text-muted tracking-normal">
          {headCount === 1
            ? labels.countOne
            : fillTemplate(labels.countOther, { count: headCount })}
        </span>
      </h2>
      {people.length === 0 ? (
        <p className="mt-2 text-muted">{labels.namesUnknown}</p>
      ) : (
        <>
          {canChoose ? <p className="mt-2 text-muted">{labels.choose}</p> : null}
          <ul
            id="live-cast-list"
            className="mt-5 grid grid-cols-4 gap-x-1.5 gap-y-3.5 md:grid-cols-[repeat(auto-fill,88px)] md:gap-x-3 md:gap-y-4"
          >
            {people.map((person, index) => (
              <li
                key={person.id ?? person.name}
                data-nav-person=""
                className={cn(
                  !expanded && index >= SHOWN && 'hidden',
                  !expanded && index >= SHOWN_PHONE && index < SHOWN && 'max-md:hidden',
                )}
              >
                <Member person={person} chosenId={chosenId} canChoose={canChoose} labels={labels} />
              </li>
            ))}
          </ul>
          {people.length > SHOWN_PHONE ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="live-cast-list"
              onClick={() => setExpanded(!expanded)}
              className={cn(MORE_BUTTON, 'mt-2', people.length <= SHOWN && 'md:hidden')}
              data-testid="live-cast-more"
            >
              {expanded ? labels.showFewer : fillTemplate(labels.showAll, { count: people.length })}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}

function Member({
  person,
  chosenId,
  canChoose,
  labels,
}: Pick<LiveCastProps, 'chosenId' | 'canChoose' | 'labels'> & { person: CastMember }) {
  const guest = person.isGuest ? <span className="block text-muted">{labels.guest}</span> : null;
  const text = 'text-center text-[12.5px] leading-[1.35] [overflow-wrap:anywhere]';
  if (person.id === null) {
    return (
      <p className={cn(text, 'flex min-h-[72px] flex-col justify-center')}>
        {person.name}
        {guest}
      </p>
    );
  }
  const chosen = person.id === chosenId;
  return (
    <Link
      href={canChoose && person.chooseHref ? person.chooseHref : person.href}
      // Choosing changes the list further down, so the page stays where it is.
      scroll={!canChoose}
      aria-current={chosen ? 'true' : undefined}
      data-testid={`live-cast-${person.id}`}
      className={cn(
        text,
        'block hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
        chosen && 'text-accent',
      )}
    >
      <span
        className={cn(
          'relative mx-auto mb-1.5 block aspect-square w-full max-w-[72px] rounded-full',
          chosen && 'outline outline-[3px] outline-accent outline-offset-[3px]',
          // Only the picture fades: the names stay readable. The one pressed comes back.
          chosenId !== null &&
            !chosen &&
            'opacity-55 has-data-pending:opacity-100 has-data-pending:transition-opacity has-data-pending:delay-100 motion-reduce:has-data-pending:duration-0',
        )}
      >
        <TalentAvatar picture={person.picture} color={person.color} size="fill" />
        <LinkPendingRing placement="avatar" />
      </span>
      {person.name}
      {guest}
      {chosen ? <span className="sr-only"> — {labels.chosen}</span> : null}
    </Link>
  );
}
