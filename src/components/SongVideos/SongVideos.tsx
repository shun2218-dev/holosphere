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

/** Two rows of seven (three of five below `lg`), and two on phones, before the rest is asked for. */
const FIRST_WIDE = 14;

/**
 * The videos on screen before "show the rest": all of them once `allHref` is null.
 * The song page's structured data lists the same ones.
 */
export function shownSongVideos<T>(videos: readonly T[], allHref: string | null): readonly T[] {
  return allHref ? videos.slice(0, FIRST_WIDE) : videos;
}
const FIRST_PHONE = 6;

const LINK =
  'inline-flex min-h-11 items-center underline decoration-white/40 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

/**
 * Every video of one song. No rank numbers in either order, and every video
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
  const shown = shownSongVideos(videos, allHref);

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
          {videos.length > 1 ? (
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
        <ol className="grid list-none grid-cols-3 gap-x-2.5 gap-y-5 md:grid-cols-5 md:gap-x-3 md:gap-y-7 lg:grid-cols-7">
          {shown.map((video, index) => (
            <li
              key={video.id}
              className={cn('min-w-0', allHref && index >= FIRST_PHONE && 'hidden md:block')}
              data-testid={`song-video-${video.id}`}
            >
              <a
                href={`https://www.youtube.com/watch?v=${video.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
              >
                {video.vertical ? (
                  <VideoArt videoId={video.id} shape="tall" />
                ) : (
                  <LandscapeArt videoId={video.id} />
                )}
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
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {allHref && videos.length > FIRST_PHONE ? (
          <>
            <MoreLink href={allHref} className="md:hidden" testId="song-more-phone">
              {rest(FIRST_PHONE)}
            </MoreLink>
            {videos.length > FIRST_WIDE ? (
              <MoreLink href={allHref} className="max-md:hidden" testId="song-more">
                {rest(FIRST_WIDE)}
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

/** The whole landscape picture, in the same 9:16 box as the vertical ones. */
function LandscapeArt({ videoId }: { videoId: string }) {
  return (
    <span className="relative flex aspect-[9/16] items-center overflow-hidden rounded-lg bg-page">
      <span aria-hidden="true" className="absolute -inset-4 opacity-60 blur-md saturate-200">
        <VideoArt videoId={videoId} shape="fill" />
      </span>
      <span className="relative block w-full">
        <VideoArt videoId={videoId} shape="wide" />
      </span>
    </span>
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
