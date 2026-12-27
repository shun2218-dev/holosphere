import { VideoArt } from '@/components/VideoArt/VideoArt';
import { formatMusicDate } from '@/components/VideoCard/VideoCard';
import { type SongGains, songGrowth } from '@/domain/song/song-growth';
import type { HighlightVideo } from '@/domain/talent/music-highlights';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatCount, formatCountUp } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export interface TalentSongsProps {
  /** Unique on the page; also the test id. */
  id: string;
  heading: string;
  videos: readonly HighlightVideo[];
  /** Said under the heading when there are no videos (#529). */
  empty: string;
  /**
   * `three`: large cards, side by side on a PC and scrolled sideways on a phone, with
   * 「この7日」 after the gain. `four`: two per row on a phone, four on a PC.
   */
  columns: 'three' | 'four';
  /** Views each video gained in its last 7 days, by id (#432). A missing one shows 「—」. */
  gains: SongGains;
  locale: Locale;
  labels: {
    growth: Dictionary['talent']['songGrowth'];
    /** 「{count}回」 */
    count: string;
    /** Read out for a hidden count. */
    statHidden: string;
  };
}

/**
 * A few of one talent's own songs (#432): the views, the last 7 days' gain, and how far
 * the song is from the round number before its next one (`view-milestones.ts`). With
 * none, it says so.
 */
export function TalentSongs({
  id,
  heading,
  videos,
  empty,
  columns,
  gains,
  locale,
  labels,
}: TalentSongsProps) {
  const title = (
    <h2 id={id} className="font-light text-[22px] tracking-[-0.02em] md:text-2xl">
      {heading}
    </h2>
  );
  if (videos.length === 0) {
    return (
      <section aria-labelledby={id} data-testid={id}>
        {title}
        <p className="mt-4 text-muted text-sm" data-testid={`${id}-empty`}>
          {empty}
        </p>
      </section>
    );
  }
  const large = columns === 'three';
  const g = labels.growth;
  return (
    <section aria-labelledby={id} data-testid={id}>
      {title}
      <ul
        className={cn(
          'mt-4 md:mt-5',
          large
            ? // A phone scrolls the three sideways, the next card peeking in.
              '-mr-5 flex snap-x gap-3.5 overflow-x-auto pr-5 pb-2 md:mr-0 md:grid md:grid-cols-3 md:gap-x-5 md:overflow-visible md:pr-0 md:pb-0'
            : 'grid grid-cols-2 gap-x-3.5 gap-y-5.5 md:gap-x-5 md:gap-y-6 lg:grid-cols-4',
        )}
      >
        {videos.map((video) => {
          const growth = songGrowth(video.viewCount, gains, video.id);
          return (
            <li
              key={video.id}
              // `relative` keeps the sr-only words inside the card: on a phone the cards
              // scroll sideways, and text placed outside them would scroll the page too.
              className={cn('relative min-w-0', large && 'w-[270px] shrink-0 snap-start md:w-auto')}
            >
              <a
                href={`https://www.youtube.com/watch?v=${video.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="group block tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
              >
                <VideoArt videoId={video.id} shape="wide" size="lg" />
                <span className="mt-2 line-clamp-2 font-medium leading-normal transition-colors group-hover:text-accent motion-reduce:transition-none md:mt-2.5">
                  {video.title}
                </span>
                <span className={cn('block text-[13px] text-muted', large && 'max-md:hidden')}>
                  {formatMusicDate(video.startedAt, locale)}
                </span>
                <span
                  className={cn(
                    'flex flex-wrap items-baseline md:mt-1',
                    large ? 'gap-x-2.5' : 'gap-x-1.5 md:gap-x-2',
                  )}
                >
                  <span
                    className={cn(
                      'font-light tracking-[-0.02em]',
                      large ? 'text-xl md:text-[22px]' : 'text-[17px] md:text-[19px]',
                    )}
                    data-testid={`${id}-views-${video.id}`}
                  >
                    {video.viewCount === null ? (
                      <>
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">{labels.statHidden}</span>
                      </>
                    ) : (
                      fillTemplate(labels.count, { count: formatCount(video.viewCount, locale) })
                    )}
                  </span>
                  <span
                    className="text-[12px] text-accent md:text-[13px]"
                    data-testid={`${id}-gain-${video.id}`}
                  >
                    {growth.gain === null ? (
                      <>
                        <span aria-hidden="true">
                          {g.none}
                          {large ? ` ${g.window}` : null}
                        </span>
                        <span className="sr-only">{g.noneAria}</span>
                      </>
                    ) : (
                      <>
                        {fillTemplate(g.gain, { count: formatCount(growth.gain, locale) })}
                        {large ? ` ${g.window}` : <span className="sr-only"> {g.window}</span>}
                      </>
                    )}
                  </span>
                </span>
                {growth.milestone ? (
                  <span className="block" data-testid={`${id}-milestone-${video.id}`}>
                    <span
                      aria-hidden="true"
                      className="mt-1 block h-[3px] rounded-[2px] bg-white/12 md:mt-1.5"
                    >
                      <span
                        className={cn(
                          'block h-full rounded-[2px]',
                          growth.milestone.near ? 'bg-accent' : 'bg-white/38',
                        )}
                        style={{ width: `${Math.floor(growth.milestone.progress * 100)}%` }}
                      />
                    </span>
                    <span
                      className={cn('mt-1 block text-[12px] text-muted', large && 'md:text-[13px]')}
                    >
                      {fillTemplate(g.milestone, {
                        target: formatCount(growth.milestone.target, locale),
                      })}
                      {'　'}
                      <span className="text-ink">
                        {fillTemplate(g.remaining, {
                          count: formatCountUp(growth.milestone.remaining, locale),
                        })}
                      </span>
                    </span>
                  </span>
                ) : null}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
