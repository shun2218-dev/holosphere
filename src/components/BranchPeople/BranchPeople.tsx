import Link from 'next/link';
import { Fragment } from 'react';

import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { cn } from '@/utils/cn';

export interface BranchPerson {
  id: string;
  /** In the page's language. */
  name: string;
  /** Their colour (hex). */
  color: string;
  picture?: TalentAvatarProps['picture'];
  href: string;
}

export interface BranchPeopleProps {
  /** In the order to show them: never by a number. */
  people: readonly BranchPerson[];
  /** Eight in a row on a wide screen, instead of five. */
  wide?: boolean;
  /** The list's name, when no heading names it. */
  labelledBy?: string;
}

/**
 * アバター in rows of five, each with the name under it in the talent's colour, and a link to
 * their page (#651). It shows no number about anyone.
 */
export function BranchPeople({ people, wide = false, labelledBy }: BranchPeopleProps) {
  return (
    <ul
      aria-labelledby={labelledBy}
      className={cn(
        // Five of 132px and the gaps between them, at most.
        'grid grid-cols-5 gap-x-1.5 gap-y-3 max-[359px]:gap-x-1 md:gap-x-3.5 md:gap-y-[18px]',
        wide ? 'max-lg:max-w-[716px] lg:grid-cols-8' : 'max-w-[716px]',
      )}
    >
      {people.map(({ id, name, color, picture, href }) => (
        <li key={id} className="min-w-0">
          <Link
            href={href}
            // The name is in pieces, which some screen readers would read apart.
            aria-label={name}
            className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
          >
            <TalentAvatar picture={picture} color={color} size="squareFill" />
            <span
              className="mt-1.5 block text-xs leading-[1.4] tracking-[-0.02em] max-[359px]:tracking-[-0.05em] [line-break:strict] [overflow-wrap:anywhere] md:mt-2 md:text-sm"
              style={{ color: talentNameColor(color) ?? undefined }}
            >
              <NamePieces name={name} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * A name for a narrow column. It breaks at a space or after 「・」 first. When one piece is
 * wider than the column it breaks inside, but its first two letters stay together, and
 * so do its last two, so no line is a single letter.
 */
function NamePieces({ name }: { name: string }) {
  return name.split(' ').map((word, wordIndex) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a name's pieces never move.
    <Fragment key={wordIndex}>
      {wordIndex > 0 ? ' ' : null}
      {word.split(/(?<=・)/).map((piece, index) => {
        const letters = [...piece];
        // The 「・」 isn't a letter, and stays with the two before it.
        const end = Math.max(0, letters.length - (piece.endsWith('・') ? 3 : 2));
        // One letter before the last two would be alone: then nothing breaks.
        const start = end > 1 ? 2 : 0;
        const last = end > 1 ? end : 0;
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a name's pieces never move.
            key={index}
            className="inline-block max-w-full decoration-1 underline-offset-4 group-hover:underline"
          >
            <span className="whitespace-nowrap">{letters.slice(0, start).join('')}</span>
            {letters.slice(start, last).join('')}
            <span className="whitespace-nowrap">{letters.slice(last).join('')}</span>
          </span>
        );
      })}
    </Fragment>
  ));
}
