import Link from 'next/link';
import { Fragment } from 'react';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { cn } from '@/utils/cn';

import { nameGroups } from './name-groups';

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
        <li key={id} data-nav-person="" className="min-w-0">
          <Link
            href={href}
            // The name is in pieces, which some screen readers would read apart.
            aria-label={name}
            className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
          >
            <span className="relative block">
              <TalentAvatar picture={picture} color={color} size="squareFill" />
              <LinkPendingRing placement="square" />
            </span>
            <span
              className="mt-1.5 block text-xs leading-[1.4] tracking-[-0.02em] max-[359px]:tracking-[-0.05em] md:mt-2 md:text-sm"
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
 * A name for a narrow column. It breaks at a space or after 「・」 first, and inside a piece
 * wider than the column only between two groups of letters.
 */
function NamePieces({ name }: { name: string }) {
  return name.split(' ').map((word, wordIndex) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a name's pieces never move.
    <Fragment key={wordIndex}>
      {wordIndex > 0 ? ' ' : null}
      {word.split(/(?<=・)/).map((piece, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a name's pieces never move.
          key={index}
          className="inline-block max-w-full decoration-1 underline-offset-4 group-hover:underline"
        >
          {nameGroups(piece).map((group, groupIndex) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a name's groups never move.
            <Fragment key={groupIndex}>
              {groupIndex > 0 ? <wbr /> : null}
              <span className="whitespace-nowrap">{group}</span>
            </Fragment>
          ))}
        </span>
      ))}
    </Fragment>
  ));
}
