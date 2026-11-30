import Link from 'next/link';
import type { CSSProperties } from 'react';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { formatMusicDate } from '@/components/VideoCard/VideoCard';
import type { TalentRef, VideoRef } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatDuration } from '@/utils/format';

export type TagVideosLabels = Dictionary['tag']['videos'];

export interface TagVideoItem extends VideoRef {
  /** Without an `href`, the name is plain text. */
  talent: TalentRef;
  startedAt: string;
  /** 0 when unknown. */
  durationMin: number;
}

export interface TagVideosProps {
  /** Newest first. */
  videos: readonly TagVideoItem[];
  locale: Locale;
  labels: TagVideosLabels;
}

/** Four videos are two rows of two, so the fourth isn't alone below the others. */
const largeCount = (total: number): number => (total === 4 ? 4 : 3);

/** The columns from `sm`. One video has its text beside its picture instead. */
const LARGE_COLUMNS: Record<number, string> = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2',
};

/**
 * The last card takes the rest of its row, with its text beside its picture, so the
 * row has no empty cell. The picture stays one column wide. `--three` and `--four`
 * are how many columns the card takes out of three (`md`) and out of four (`lg`).
 * Each set of classes has its own range of widths, so they never conflict.
 */
const SPAN_OF_THREE: Record<number, string> = {
  2: 'md:max-lg:col-span-2',
  3: 'md:max-lg:col-span-3',
};
const SPAN_OF_FOUR: Record<number, string> = {
  2: 'lg:col-span-2',
  3: 'lg:col-span-3',
  4: 'lg:col-span-4',
};
/** How many columns the last of `count` cards takes: 1 when the row is full. */
const lastSpan = (count: number, columns: number): number =>
  count % columns === 0 ? 1 : columns - (count % columns) + 1;

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';
/** The picture is outside the link's own box when it's beside the text. */
const ART_FOCUS =
  'group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-focus';

/**
 * A tag's newest videos: three large ones that reach the page's edges, then rows on
 * phones, three columns from `md` and four from `lg`. The order is only by date.
 * Picking a video opens it on YouTube (`docs/OOUI_MODEL.md` §3.3).
 */
export function TagVideos({ videos, locale, labels }: TagVideosProps) {
  const large = videos.slice(0, largeCount(videos.length));
  const rest = videos.slice(large.length);
  const single = large.length === 1;

  return (
    <section aria-labelledby="tag-videos" data-testid="tag-recent">
      <h2
        id="tag-videos"
        className="px-5 pb-3 font-light text-2xl leading-normal tracking-[-0.02em] md:px-10 md:pb-4"
      >
        {labels.heading}
      </h2>
      <ul
        className={cn('grid gap-x-1 gap-y-6', LARGE_COLUMNS[large.length])}
        data-testid="tag-videos-large"
      >
        {large.map((video, index) => (
          <li key={video.id} className="min-w-0" data-testid={`tag-video-${video.id}`}>
            <article
              className={cn(
                single &&
                  'sm:relative sm:flex sm:min-h-[min(33.75vw,432px)] sm:flex-col sm:justify-center sm:pl-[60%]',
              )}
            >
              <VideoLink video={video} className="-outline-offset-2">
                <span
                  className={cn(
                    'block -outline-offset-2',
                    single && `sm:absolute sm:top-0 sm:left-0 sm:w-[60%] ${ART_FOCUS}`,
                  )}
                >
                  <VideoArt
                    videoId={video.id}
                    shape="bleed"
                    size="lg"
                    accentColor={video.talent.color}
                    eager={index < 2}
                  />
                </span>
                <h3
                  className={cn(
                    'mx-5 mt-2.5 line-clamp-3 font-medium text-[17px] leading-normal transition-colors [overflow-wrap:anywhere] group-hover:text-accent motion-reduce:transition-none md:mt-3.5',
                    !single && 'sm:mx-3.5',
                  )}
                >
                  {video.title}
                </h3>
              </VideoLink>
              <Details
                video={video}
                locale={locale}
                labels={labels}
                className={cn('mx-5', !single && 'sm:mx-3.5')}
              />
            </article>
          </li>
        ))}
      </ul>

      {rest.length > 0 ? (
        <ul
          className="grid gap-x-5 gap-y-[18px] px-5 pt-8 md:grid-cols-3 md:gap-y-8 md:px-10 md:pt-12 lg:grid-cols-4"
          data-testid="tag-videos-rest"
        >
          {rest.map((video, index) => {
            const isLast = index === rest.length - 1;
            const three = isLast ? lastSpan(rest.length, 3) : 1;
            const four = isLast ? lastSpan(rest.length, 4) : 1;
            return (
              <li
                key={video.id}
                className={cn('min-w-0', SPAN_OF_THREE[three], SPAN_OF_FOUR[four])}
                style={{ '--three': three, '--four': four } as CSSProperties}
                data-testid={`tag-video-${video.id}`}
              >
                <article
                  className={cn(
                    'relative max-md:min-h-[84px] max-md:pl-[162px]',
                    three > 1 &&
                      'md:max-lg:min-h-[170px] md:max-lg:pl-[calc((100%+20px)/var(--three))]',
                    four > 1 && 'lg:min-h-[162px] lg:pl-[calc((100%+20px)/var(--four))]',
                  )}
                >
                  <VideoLink video={video} className="outline-offset-4">
                    <span
                      className={cn(
                        'top-0 left-0 block rounded-lg max-md:absolute max-md:w-[148px]',
                        ART_FOCUS,
                        three > 1 &&
                          'md:max-lg:absolute md:max-lg:w-[calc((100%+20px)/var(--three)-20px)]',
                        four > 1 && 'lg:absolute lg:w-[calc((100%+20px)/var(--four)-20px)]',
                      )}
                    >
                      <VideoArt
                        videoId={video.id}
                        shape="wide"
                        size="sm"
                        accentColor={video.talent.color}
                      />
                    </span>
                    <h3
                      className={cn(
                        'line-clamp-2 font-medium text-[15px] leading-normal transition-colors [overflow-wrap:anywhere] group-hover:text-accent motion-reduce:transition-none max-md:min-h-11',
                        // Beside the picture, a margin here would move the whole card down.
                        three === 1 && 'md:max-lg:mt-2.5',
                        four === 1 && 'lg:mt-2.5',
                      )}
                    >
                      {video.title}
                    </h3>
                  </VideoLink>
                  <Details video={video} locale={locale} labels={labels} />
                </article>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

/** The picture and the title are one link, named by the title. */
function VideoLink({
  video,
  className,
  children,
}: {
  video: TagVideoItem;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={video.watchUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('group block', FOCUS, className)}
      data-testid={`tag-video-link-${video.id}`}
    >
      {children}
    </a>
  );
}

function Details({
  video,
  locale,
  labels,
  className,
}: {
  video: TagVideoItem;
  locale: Locale;
  labels: TagVideosLabels;
  className?: string;
}) {
  const { talent } = video;
  return (
    <div className={cn('text-[13px] leading-normal', className)}>
      {talent.href ? (
        <Link
          href={talent.href}
          className={cn(
            'inline-flex min-h-11 min-w-11 max-w-full items-center transition-colors [overflow-wrap:anywhere] hover:text-accent motion-reduce:transition-none',
            FOCUS,
          )}
        >
          {talent.name}
        </Link>
      ) : (
        <span className="flex min-h-11 items-center [overflow-wrap:anywhere]">{talent.name}</span>
      )}
      <p className="text-muted tabular-nums">
        {formatMusicDate(video.startedAt, locale)}
        {labels.separator}
        {video.durationMin > 0 ? (
          formatDuration(video.durationMin, locale)
        ) : (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">{labels.unknownLength}</span>
          </>
        )}
      </p>
    </div>
  );
}
