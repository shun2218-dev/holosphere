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
 * tag page, with how many videos, in the same link. Most first.
 * With none, it says so (#529).
 */
export function TalentGames({ games, headingId, labels, locale, className }: TalentGamesProps) {
  const title = (
    <h2 id={headingId} className="font-light text-[22px] tracking-[-0.02em] lg:text-2xl">
      {labels.heading}
    </h2>
  );
  if (games.length === 0) {
    return (
      <div className={className} data-testid="talent-games">
        {title}
        <p className="mt-4 text-muted text-sm" data-testid="talent-games-empty">
          {labels.empty}
        </p>
      </div>
    );
  }
  const sorted = games.toSorted((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  const number = new Intl.NumberFormat(locale);

  return (
    <div className={className} data-testid="talent-games">
      {title}
      <ul className="mt-1 flex flex-wrap gap-x-[18px] text-[15px] lg:mt-2 lg:gap-x-6 lg:text-[17px]">
        {sorted.map((game) => (
          <li key={game.tag} className="flex min-w-0 max-w-full">
            {/* The name and its count are one link, at least 44px each way to touch.
              The count never leaves its name; only a name too long for the line breaks,
              inside itself. */}
            <Link
              href={tagPath(locale, game.tag)}
              data-testid={`top-game-${game.tag}`}
              className={cn(
                'group inline-flex min-h-11 min-w-11 max-w-full items-center gap-1 lg:gap-1.5',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
              )}
            >
              <span className="min-w-0 underline decoration-1 underline-offset-4 transition-colors [overflow-wrap:anywhere] group-hover:text-accent motion-reduce:transition-none">
                {game.tag}
              </span>
              <span className="shrink-0 whitespace-nowrap text-[13px] text-muted tabular-nums lg:text-sm">
                {game.count === 1
                  ? fillTemplate(labels.countOne, { count: number.format(game.count) })
                  : fillTemplate(labels.countOther, { count: number.format(game.count) })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
