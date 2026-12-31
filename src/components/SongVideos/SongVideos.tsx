import Link from 'next/link';
import { Fragment } from 'react';

import {
  AnniversaryBadges,
  type AnniversaryLabels,
} from '@/components/AnniversaryBadges/AnniversaryBadges';
import { FacetChip } from '@/components/MusicFacetBar/MusicFacetBar';
import { Icon } from '@/components/ui/Icon';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { formatMusicDate, MusicStat, type VideoCardLabels } from '@/components/VideoCard/VideoCard';
import type { AnniversaryBadge } from '@/domain/song/song-anniversary';
import type { MusicDisplayKind } from '@/domain/video/music';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export type SongVideosLabels = Dictionary['music']['songHub']['videos'];

export interface SongVideoItem {
  id: string;
  title: string;
  vertical: boolean;
  kind: MusicDisplayKind;
  /** Everyone in it, host first. `href` is null for someone not in the roster. */
  talents: readonly { id: string; name: string; href: string | null }[];
  startedAt: string;
  viewCount: number | null;
  badges?: readonly AnniversaryBadge[];
}

export interface SongVideosProps {
  /** The whole list, in order. */
  videos: readonly SongVideoItem[];
  sort: 'chrono' | 'views';
  /** The other order, with the same filters. */
  sortHref: string;
  /** One per kind that has videos, or is selected. */
  chips: readonly { key: string; label: string; href: string; selected: boolean }[];
  /** Removes every filter. Null when none is on. */
  clearHref: string | null;
  /** Shows every video. Null once they are all shown. */
  allHref: string | null;
  /** When the view counts were read, already localized. */
  asOf: string | null;
  locale: Locale;
  labels: SongVideosLabels;
  cardLabels: VideoCardLabels;
  anniversaryLabels?: AnniversaryLabels;
}

export type VideoShape = 'wide' | 'tall';

/** One heading's videos, as the page lists them. */
export interface SongVideoGroup<T> {
  shape: VideoShape;
  /** With those behind "show the rest". */
  total: number;
  /** On screen now. */
  shown: readonly T[];
  /** On a phone, only this many of `shown`. */
  onPhone: number;
}

/**
 * How many videos are on screen before "show the rest", on wide screens and on phones:
 * two rows of each shape, but one row of Shorts when they come after the wide videos.
 */
const FIRST = {
  wide: { pc: 8, phone: 4 },
  tall: { pc: 14, phone: 6 },
  tallAfterWide: { pc: 7, phone: 3 },
} as const;

/**
 * Wide videos and Shorts apart, so each is in its own shape (#671): the wide ones first,
 * each in the order of `videos`. A shape the song has none of is left out.
 */
export function groupSongVideos<T extends { vertical: boolean }>(
  videos: readonly T[],
  allHref: string | null,
): SongVideoGroup<T>[] {
  const wide = videos.filter(({ vertical }) => !vertical);
  const tall = videos.filter(({ vertical }) => vertical);
  const group = (shape: VideoShape, all: readonly T[], first: { pc: number; phone: number }) => ({
    shape,
    total: all.length,
    shown: allHref ? all.slice(0, first.pc) : all,
    onPhone: allHref ? Math.min(all.length, first.phone) : all.length,
  });
  return [
    group('wide', wide, FIRST.wide),
    group('tall', tall, wide.length > 0 ? FIRST.tallAfterWide : FIRST.tall),
  ].filter(({ total }) => total > 0);
}

/**
 * The videos on screen before "show the rest", in the order of the screen: all of them
 * once `allHref` is null. The song page's structured data lists the same ones.
 */
export function shownSongVideos<T extends { vertical: boolean }>(
  videos: readonly T[],
  allHref: string | null,
): readonly T[] {
  return groupSongVideos(videos, allHref).flatMap(({ shown }) => shown);
}

const GRID: Record<VideoShape, string> = {
  wide: 'grid-cols-2 md:grid-cols-4 md:gap-x-4',
  tall: 'grid-cols-3 md:grid-cols-5 md:gap-x-3 lg:grid-cols-7',
};

const LINK =
  'inline-flex min-h-11 items-center underline decoration-white/40 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

/**
 * Every video of one song, wide videos and Shorts apart. No rank numbers in either order, and every video
 * looks the same: the views order is one way to look, not a ranking.
 *
 * Filters and "show the rest" are plain links, so the URL holds the state. They
 * keep the scroll position.
 */
export function SongVideos({
  videos,
  sort,
  sortHref,
  chips,
  clearHref,
  allHref,
  asOf,
  locale,
  labels,
  cardLabels,
  anniversaryLabels,
}: SongVideosProps) {
  const number = new Intl.NumberFormat(locale);
  const rest = (shown: number) =>
    fillTemplate(labels.more, { count: number.format(videos.length - shown) });
  const groups = groupSongVideos(videos, allHref);
  const sum = (count: (group: SongVideoGroup<SongVideoItem>) => number) =>
    groups.reduce((total, group) => total + count(group), 0);
  const onPc = sum(({ shown }) => shown.length);
  const onPhone = sum((group) => group.onPhone);

  return (
    <section
      aria-labelledby="song-videos"
      className="flex flex-col gap-6"
      data-testid="song-videos"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="flex flex-wrap items-baseline gap-x-5">
          <h2 id="song-videos" className="font-light text-2xl tracking-[-0.02em]">
            {sort === 'views' ? labels.headingViews : labels.headingChrono}
          </h2>
          {/* The order is within each shape, so one of each has nothing to sort. */}
          {groups.some(({ total }) => total > 1) ? (
            <Link
              href={sortHref}
              scroll={false}
              className={cn(LINK, 'text-sm')}
              data-testid="song-sort"
            >
              {sort === 'views' ? labels.toChrono : labels.toViews}
            </Link>
          ) : null}
        </div>
        <nav aria-label={labels.filtersAria} className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <FacetChip
              key={chip.key}
              href={chip.href}
              selected={chip.selected}
              selectedHint={chip.key === 'all' ? labels.selected : labels.selectedHint}
              testId={`song-kind-${chip.key}`}
              scroll={false}
            >
              {chip.label}
            </FacetChip>
          ))}
          {clearHref ? (
            <Link
              href={clearHref}
              scroll={false}
              className={cn(LINK, 'px-2 text-sm')}
              data-testid="song-clear"
            >
              {labels.clear}
            </Link>
          ) : null}
        </nav>
      </div>

      {videos.length === 0 ? (
        <p data-testid="song-videos-empty">{labels.empty}</p>
      ) : (
        <div className="flex flex-col gap-8 md:gap-11">
          {groups.map(({ shape, total, shown, onPhone }) => (
            <div key={shape} data-testid={`song-videos-${shape}`}>
              {groups.length > 1 ? (
                <h3 className="mb-3.5 text-xl">
                  {labels[shape]}{' '}
                  <span className="ml-1.5 text-muted text-sm">
                    {fillTemplate(labels.count, { count: number.format(total) })}
                  </span>
                </h3>
              ) : null}
              <ol className={cn('grid list-none gap-x-2.5 gap-y-5 md:gap-y-7', GRID[shape])}>
                {shown.map((video, index) => (
                  <li
                    key={video.id}
                    className={cn('min-w-0', index >= onPhone && 'hidden md:block')}
                    data-testid={`song-video-${video.id}`}
                  >
                    <a
                      href={`https://www.youtube.com/watch?v=${video.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
                    >
                      <VideoArt videoId={video.id} shape={shape} />
                      {/* Text, not alt: the link keeps its name when the picture is missing. */}
                      <span className="sr-only">{video.title}</span>
                    </a>
                    <Talents talents={video.talents} locale={locale} labels={labels} />
                    <div className="text-[13px] text-muted leading-normal tabular-nums">
                      <span className="block">{cardLabels[video.kind]}</span>
                      <span className="block">{formatMusicDate(video.startedAt, locale)}</span>
                      <MusicStat
                        label={cardLabels.views}
                        value={video.viewCount}
                        hiddenLabel={cardLabels.statHidden}
                        locale={locale}
                        testId={`song-video-views-${video.id}`}
                      />
                    </div>
                    {video.badges && video.badges.length > 0 ? (
                      <AnniversaryBadges
                        badges={video.badges}
                        locale={locale}
                        labels={anniversaryLabels}
                      />
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {allHref && videos.length > onPhone ? (
          <>
            <MoreLink href={allHref} className="md:hidden" testId="song-more-phone">
              {rest(onPhone)}
            </MoreLink>
            {videos.length > onPc ? (
              <MoreLink href={allHref} className="max-md:hidden" testId="song-more">
                {rest(onPc)}
              </MoreLink>
            ) : null}
          </>
        ) : null}
        {asOf ? (
          <p className="text-[13px] text-muted" data-testid="song-hub-as-of">
            {asOf}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** Up to this many names are all shown; a bigger group folds after the host. */
const NAMES_SHOWN = 3;

/**
 * Each name leads to that talent. Folding needs no JavaScript. A name stays in
 * one piece with the comma after it, so a comma never starts a line.
 */
function Talents({
  talents,
  locale,
  labels,
}: Pick<SongVideoItem, 'talents'> & Pick<SongVideosProps, 'locale' | 'labels'>) {
  const names = (list: SongVideoItem['talents']) =>
    list.map(({ id, name, href }, index) => (
      <Fragment key={id}>
        {index > 0 && locale !== 'ja' ? ' ' : null}
        <span className="inline-block py-1">
          {href ? (
            <Link
              href={href}
              className="py-1 transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none"
            >
              {name}
            </Link>
          ) : (
            name
          )}
          {index < list.length - 1 ? (locale === 'ja' ? '、' : ',') : null}
        </span>
      </Fragment>
    ));
  const folds = talents.length > NAMES_SHOWN;

  return (
    <div className="mt-1 font-medium leading-normal">
      {names(folds ? talents.slice(0, 1) : talents)}
      {folds ? (
        <details className="group/more">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 py-1.5 text-[13px] text-muted hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
            {fillTemplate(labels.moreTalents, {
              count: new Intl.NumberFormat(locale).format(talents.length - 1),
            })}
            <Icon
              name="caret-down"
              className="-rotate-90 transition-transform group-open/more:rotate-0 motion-reduce:transition-none"
            />
          </summary>
          {names(talents.slice(1))}
        </details>
      ) : null}
    </div>
  );
}

function MoreLink({
  href,
  className,
  testId,
  children,
}: {
  href: string;
  className: string;
  testId: string;
  children: string;
}) {
  // The wrapper hides the link, so `hidden` never competes with `inline-flex`.
  return (
    <span className={className}>
      <Link
        href={href}
        scroll={false}
        data-testid={testId}
        className="inline-flex min-h-12 items-center border border-accent px-6 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
      >
        {children}
      </Link>
    </span>
  );
}
