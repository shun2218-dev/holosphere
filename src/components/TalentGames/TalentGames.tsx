import Link from 'next/link';

import { tagPath } from '@/domain/tag/tag-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface TalentGame {
  /** The tag: a game, a work or a project. */
  tag: string;
  /** How many of their own videos have it. */
  count: number;
}

export interface TalentGamesProps {
  games: readonly TalentGame[];
  /** The id of the `h2`, for the section's `aria-labelledby`. */
  headingId: string;
  labels: Dictionary['talent']['games'];
  locale: Locale;
  className?: string;
}

/**
 * The games and topics in a talent's own videos (#388): each one a text link to its
 * tag page, with how many videos. A link and its count never break apart. Most
 * first. Renders nothing when there are none, so the page can leave the section out.
 */
export function TalentGames({ games, headingId, labels, locale, className }: TalentGamesProps) {
  if (games.length === 0) return null;
  const sorted = games.toSorted((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  const number = new Intl.NumberFormat(locale);

  return (
    <div className={className} data-testid="talent-games">
      <h2 id={headingId} className="font-light text-[22px] tracking-[-0.02em] lg:text-2xl">
        {labels.heading}
      </h2>
      <ul className="mt-1 flex flex-wrap gap-x-[18px] text-[15px] lg:mt-2 lg:gap-x-6 lg:text-[17px]">
        {sorted.map((game) => (
          // The count stays beside its link. Only a tag too long for the line breaks, inside itself.
          <li key={game.tag} className="flex min-w-0 max-w-full items-center">
            <Link
              href={tagPath(locale, game.tag)}
              data-testid={`top-game-${game.tag}`}
              // 44px tall, to touch.
              className={cn(
                'inline-flex min-h-11 min-w-0 items-center underline decoration-1 underline-offset-4 [overflow-wrap:anywhere]',
                'transition-colors hover:text-accent motion-reduce:transition-none',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
              )}
            >
              {game.tag}
            </Link>
            <span className="ml-1 shrink-0 whitespace-nowrap text-[13px] text-muted tabular-nums lg:ml-1.5 lg:text-sm">
              {game.count === 1
                ? fillTemplate(labels.countOne, { count: number.format(game.count) })
                : fillTemplate(labels.countOther, { count: number.format(game.count) })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
