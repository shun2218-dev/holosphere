import Link from 'next/link';
import type { ReactNode } from 'react';

import type { EgoPerson } from '@/components/CollabEgo/CollabEgo';
import { TalentAvatar } from '@/components/TalentAvatar/TalentAvatar';
import { EGO_BOX, EGO_CENTRE, ENTRY_RINGS, entryPlaces } from '@/domain/collab/ego-map';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentCollabHref } from '@/domain/talent/talent-view';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export type CollabEntryLabels = Dictionary['collabView']['entry'];

/**
 * Someone who did many collabs lately. No count: the ring is not a ranking
 * (`docs/OOUI_MODEL.md` §6.1, owner decision 2026-12-13).
 */
export type CollabSuggestedPerson = EgoPerson;

export interface CollabEntryProps {
  /**
   * People who did many collabs in the last 30 days (`getCollabSuggestions`), at most
   * eight, maybe none, in roster order: they go round the ring in this order.
   */
  suggestions: readonly CollabSuggestedPerson[];
  /** The picker (search, branches, everyone's アバター): beside the map on a PC, below it on a phone. */
  picker: ReactNode;
  labels: CollabEntryLabels;
  locale: Locale;
  className?: string;
}

/** The line at the top of the map: who the people round it are, or that there is nobody. */
const CAPTION =
  'absolute top-[3%] left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] text-muted sm:text-[13px]';

const pct = (units: number): string => `${(units / EGO_BOX) * 100}%`;

/**
 * The collab view with nobody chosen yet (#491, design B-1): the frame of a chosen
 * talent's map (`CollabEgo`: the same rings, the same size), with an empty dashed middle
 * that asks who goes there, and round it, with no lines, people who did many collabs in
 * the last 30 days. Not a ranking (`docs/OOUI_MODEL.md` §6.1, owner decision
 * 2026-12-13): they come in roster order, with no count and no rank, and the first is
 * at the top only because the ring starts there. Each of them is a link that puts them
 * in the middle (the picker's own link); the picker sits beside the map on a PC and
 * below it on a phone.
 *
 * With nobody to suggest, a line in the caption's place says that there were no collabs
 * (#529), above the empty middle. A Server Component with no client code of its own.
 */
export function CollabEntry({ suggestions, picker, labels, locale, className }: CollabEntryProps) {
  const places = entryPlaces(suggestions.length);
  const headingId = 'collab-entry-heading';
  const captionId = 'collab-entry-caption';

  return (
    <section
      aria-labelledby={headingId}
      data-testid="collab-entry"
      className={cn(
        'grid grid-cols-1 gap-y-3 lg:grid-cols-[minmax(0,720px)_minmax(320px,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-14 lg:gap-y-0',
        className,
      )}
    >
      {/* The question: before the map on a phone, beside it on a PC. */}
      <div className="lg:col-start-2 lg:row-start-1">
        <h2
          id={headingId}
          className="font-light text-[28px] leading-[1.2] tracking-[-0.02em] lg:text-[40px]"
        >
          {labels.heading}
        </h2>
        <p className="mt-1.5 text-[13px] text-muted lg:text-[15px]">{labels.sub}</p>
      </div>

      {/* The map. Its names may reach past the sides; they never widen the page. */}
      <div className="overflow-x-clip pb-2 sm:pb-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:pb-12">
        <div
          className="relative mx-auto aspect-square w-full max-w-[720px]"
          data-testid="collab-entry-map"
        >
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${EGO_BOX} ${EGO_BOX}`}
            className="absolute inset-0 size-full overflow-visible"
          >
            {ENTRY_RINGS.map((radius) => (
              <circle
                key={radius}
                cx={EGO_CENTRE}
                cy={EGO_CENTRE}
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeOpacity={0.12}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>

          {suggestions.length > 0 ? (
            <>
              <p id={captionId} className={CAPTION} data-testid="collab-entry-caption">
                {labels.caption}
              </p>
              <ul aria-labelledby={captionId} data-testid="collab-entry-suggestions">
                {suggestions.map((person, index) => (
                  <li
                    key={person.id}
                    className="absolute w-[13%] -translate-x-1/2 -translate-y-1/2 sm:w-[10%]"
                    style={{ left: pct(places[index].x), top: pct(places[index].y) }}
                  >
                    <Link
                      href={talentCollabHref(locale, person.id)}
                      aria-label={fillTemplate(labels.suggestionLink, { name: person.name })}
                      data-testid={`collab-entry-suggestion-${person.id}`}
                      // At least 44px to tap, even where the avatar is drawn smaller (`after:`).
                      className="group relative block rounded-full after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
                    >
                      <span
                        className="block aspect-square rounded-full"
                        style={{
                          boxShadow: `0 0 0 2px var(--color-page), 0 0 0 3px ${person.color}`,
                        }}
                      >
                        <TalentAvatar picture={person.picture} color={person.color} size="fill" />
                      </span>
                      {/* Below every avatar: the ring has room under each, and nobody is
                        nearer the middle than anyone else. One line, cut short when long,
                        so it never reaches the next avatar (#422); the link says it all. */}
                      <span
                        aria-hidden="true"
                        className="absolute top-full left-1/2 mt-1 block max-w-[6em] -translate-x-1/2 truncate text-[10px] leading-[1.3] group-hover:underline sm:mt-1.5 sm:max-w-[8em] sm:text-[13px] lg:max-w-[10em]"
                        style={{ color: talentNameColor(person.color) ?? undefined }}
                        data-testid="collab-entry-name"
                      >
                        {person.name}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className={CAPTION} data-testid="collab-entry-empty">
              {labels.empty}
            </p>
          )}

          {/* The empty middle, where the chosen one will be: the size of a chosen centre. */}
          <span
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 grid aspect-square w-[24%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[1.5px] border-accent border-dashed bg-accent/5 sm:w-[18%]"
            data-testid="collab-entry-centre"
          >
            <span className="whitespace-pre-line px-1 text-center text-[11px] text-ink leading-[1.35] sm:text-[13px] lg:text-base">
              {labels.centre}
            </span>
          </span>
        </div>
      </div>

      {/* Everyone, to choose from. */}
      <div className="lg:col-start-2 lg:row-start-2 lg:pt-6">{picker}</div>
    </section>
  );
}
