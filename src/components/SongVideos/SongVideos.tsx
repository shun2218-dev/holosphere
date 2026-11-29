import Link from 'next/link';

import {
  AnniversaryBadges,
  type AnniversaryLabels,
} from '@/components/AnniversaryBadges/AnniversaryBadges';
import { FacetChip } from '@/components/MusicFacetBar/MusicFacetBar';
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
  /** Localized names, host first. */
  names: string;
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

/** Two rows on wide screens and two on phones, before the rest is asked for. */
const FIRST_WIDE = 14;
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
  const shown = allHref ? videos.slice(0, FIRST_WIDE) : videos;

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
              selectedHint={labels.selectedHint}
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
                className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
              >
                {video.vertical ? (
                  <VideoArt videoId={video.id} shape="tall" alt={video.title} />
                ) : (
                  <LandscapeArt videoId={video.id} title={video.title} />
                )}
                <span className="mt-2 line-clamp-2 font-medium leading-normal transition-colors group-hover:text-accent motion-reduce:transition-none">
                  {video.names}
                </span>
                <span className="block text-[13px] text-muted leading-normal tabular-nums">
                  <span className="block">{cardLabels[video.kind]}</span>
                  <span className="block">{formatMusicDate(video.startedAt, locale)}</span>
                  <MusicStat
                    label={cardLabels.views}
                    value={video.viewCount}
                    hiddenLabel={cardLabels.statHidden}
                    locale={locale}
                    testId={`song-video-views-${video.id}`}
                  />
                </span>
              </a>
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

/** The whole landscape picture, in the same 9:16 box as the vertical ones. */
function LandscapeArt({ videoId, title }: { videoId: string; title: string }) {
  return (
    <span className="relative flex aspect-[9/16] items-center overflow-hidden rounded-lg bg-page">
      <span aria-hidden="true" className="absolute -inset-4 opacity-60 blur-md saturate-200">
        <VideoArt videoId={videoId} shape="fill" />
      </span>
      <span className="relative block w-full">
        <VideoArt videoId={videoId} shape="wide" alt={title} />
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
        className="inline-flex min-h-12 items-center rounded-control border border-accent px-6 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
      >
        {children}
      </Link>
    </span>
  );
}
