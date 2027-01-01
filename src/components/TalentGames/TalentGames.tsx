import Link from 'next/link';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { tagPath } from '@/domain/tag/tag-url';
import type { GameCount, TalentGameList } from '@/domain/talent/talent-games';
import { watchUrl } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatDuration, formatRecentDate } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export interface TalentGamesProps {
  games: TalentGameList;
  /** The id of the `h2`, for the section's `aria-labelledby`. */
  headingId: string;
  labels: Dictionary['talent']['games'];
  locale: Locale;
  /** Today in Japan, `YYYY-MM-DD` (`japanToday`): a video from another year shows its year. */
  today: string;
  className?: string;
}

/**
 * The games a talent plays most (#707): up to four with their newest stream, then the
 * others as text links. The picture and the title go to the video, the game's name and
 * its count to the tag page. Four in a row on a PC, 2 × 2 below `lg`; fewer games keep
 * the same width. With none, it says so (#529).
 */
export function TalentGames({
  games,
  headingId,
  labels,
  locale,
  today,
  className,
}: TalentGamesProps) {
  const { top, others } = games;
  const number = new Intl.NumberFormat(locale);
  const countOf = ({ count }: GameCount) =>
    fillTemplate(count === 1 ? labels.countOne : labels.countOther, {
      count: number.format(count),
    });
  const othersId = `${headingId}-others`;

  return (
    <div className={className} data-testid="talent-games">
      <h2 id={headingId} className="font-light text-[22px] tracking-[-0.02em] lg:text-2xl">
        {labels.heading}
      </h2>
      {top.length === 0 && others.length === 0 ? (
        <p className="mt-4 text-muted text-sm" data-testid="talent-games-empty">
          {labels.empty}
        </p>
      ) : null}
      {top.length > 0 ? (
        <ul
          data-testid="top-games"
          className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5 lg:grid-cols-4 lg:gap-x-5"
        >
          {top.map((game) => {
            const { video } = game;
            return (
              // `relative`: the video's link also covers the picture, which is above the name.
              <li key={game.tag} className="relative min-w-0">
                <VideoArt videoId={video.id} shape="wide" size="sm" />
                <GameLink
                  game={game}
                  count={countOf(game)}
                  locale={locale}
                  className="flex w-fit py-2 text-base leading-[1.4] lg:text-lg"
                  nameClassName="mr-1"
                />
                <a
                  href={watchUrl(video.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`game-video-${video.id}`}
                  className={cn(
                    'group block min-h-11',
                    'after:absolute after:inset-x-0 after:top-0 after:aspect-video after:rounded-lg',
                    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4',
                    'focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-focus focus-visible:after:outline-offset-4',
                  )}
                >
                  <span className="line-clamp-2 text-[13px] leading-normal [overflow-wrap:anywhere] transition-colors group-hover:text-accent motion-reduce:transition-none">
                    {video.title}
                  </span>
                  <span className="mt-0.5 block text-muted text-xs tabular-nums lg:text-[13px]">
                    <time dateTime={video.startedAt}>
                      {formatRecentDate(video.startedAt, today, locale)}
                    </time>
                    {video.durationMin > 0
                      ? `${labels.separator}${formatDuration(video.durationMin, locale)}`
                      : null}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}
      {others.length > 0 ? (
        // All inline, so the names follow the label on its line and wrap under it.
        <div className="mt-3 text-sm" data-testid="other-games">
          {top.length > 0 ? (
            <h3 id={othersId} className="mr-5 inline text-[13px] text-muted">
              {labels.others}
            </h3>
          ) : null}
          <ul aria-labelledby={top.length > 0 ? othersId : headingId} className="inline">
            {others.map((game) => (
              <li key={game.tag} className="mr-5 inline-flex max-w-full align-baseline">
                <GameLink
                  game={game}
                  count={countOf(game)}
                  locale={locale}
                  className="inline-flex py-1"
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A game's name and its count, in one link to its tag page, at least 44px each way. A long
 * name breaks inside itself; the count never does.
 */
function GameLink({
  game,
  count,
  locale,
  className,
  nameClassName,
}: {
  game: GameCount;
  count: string;
  locale: Locale;
  className: string;
  /** The gap before the count: on the name, so a count on its own line isn't pushed in. */
  nameClassName?: string;
}) {
  return (
    <Link
      href={tagPath(locale, game.tag)}
      data-testid={`top-game-${game.tag}`}
      className={cn(
        'group min-h-11 min-w-11 max-w-full items-center',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
        className,
      )}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span
          className={cn(
            'underline decoration-1 underline-offset-4 transition-colors group-hover:text-accent motion-reduce:transition-none',
            nameClassName,
          )}
        >
          {game.tag}
        </span>{' '}
        <span className="whitespace-nowrap text-[13px] text-muted tabular-nums">{count}</span>
      </span>
    </Link>
  );
}
