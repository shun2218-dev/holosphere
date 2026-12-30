import Link from 'next/link';
import { LIST_WALL } from '@/components/ui/list-page';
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
  /** The other owner, for a video of both on a channel two talents share (#532). */
  coOwner?: TalentRef;
  startedAt: string;
  /** 0 when unknown. */
  durationMin: number;
}

export interface TagVideosProps {
  /** Newest first. */
  videos: readonly TagVideoItem[];
  locale: Locale;
  labels: TagVideosLabels;
  /** Said under the heading when there are no videos (#529): the page's own text. */
  empty: string;
}

/** Four videos are two rows of two, so the fourth isn't alone below the others. */
const largeCount = (total: number): number => (total === 4 ? 4 : 3);

/** The columns from `sm`. One video has its text beside its picture instead. */
const LARGE_COLUMNS: Record<number, string> = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2',
};

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';
/** The picture is outside the link's own box when it's beside the text. */
const ART_FOCUS =
  'group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-focus';

/**
 * A tag's newest videos: three large ones that reach the page's edges (on phones, the
 * screen's), then rows on phones, three columns from `md` and four from `lg`. Every card in the rows and
 * columns is the same, and the last row may have empty cells. The order is only by date.
 * Picking a video opens it on YouTube (`docs/OOUI_MODEL.md` §3.3). With no videos, the
 * page says so itself and leaves this out, so the text never shows twice.
 */
export function TagVideos({ videos, locale, labels, empty }: TagVideosProps) {
  const large = videos.slice(0, largeCount(videos.length));
  const rest = videos.slice(large.length);
  const single = large.length === 1;

  const title = (
    <h2
      id="tag-videos"
      className="pb-3 font-light text-2xl leading-normal tracking-[-0.02em] md:pb-4"
    >
      {labels.heading}
    </h2>
  );
  if (videos.length === 0) {
    return (
      <section aria-labelledby="tag-videos" data-testid="tag-recent">
        {title}
        <p className="text-muted text-sm" data-testid="tag-videos-empty">
          {empty}
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="tag-videos" data-testid="tag-recent">
      {title}
      <ul
        className={cn('grid gap-x-1 gap-y-6', LIST_WALL, LARGE_COLUMNS[large.length])}
        data-testid="tag-videos-large"
      >
        {large.map((video, index) => (
          <li key={video.id} className="min-w-0" data-testid={`tag-video-${video.id}`}>
            <article
              className={cn(
                single &&
                  'sm:relative sm:flex sm:min-h-[min(33.75vw,432px)] sm:flex-col sm:justify-center sm:pl-[60%] md:min-h-[min(33.75vw-27px,405px)]',
              )}
            >
              <VideoLink
                video={video}
                // `pb-1` keeps the ring off the title, and `-mt-1` below takes it back.
                // From `sm`, one video's picture is outside its link's box, so each has a ring.
                className={cn('pb-1 -outline-offset-2', single ? 'max-sm:relative' : 'relative')}
              >
                <span
                  className={cn('block', single && 'sm:absolute sm:top-0 sm:left-0 sm:w-[60%]')}
                >
                  <VideoArt
                    videoId={video.id}
                    shape="bleed"
                    size="lg"
                    accentColor={video.talent.color}
                    eager={index < 2}
                  />
                  {single ? <FocusRing className="max-sm:hidden" /> : null}
                </span>
                <h3
                  className={cn(
                    'mx-5 mt-2.5 line-clamp-3 font-medium text-[17px] leading-normal transition-colors [overflow-wrap:anywhere] group-hover:text-accent motion-reduce:transition-none md:mt-3.5',
                    !single && 'sm:mx-3.5 md:mx-0',
                  )}
                >
                  {video.title}
                </h3>
                <FocusRing className={single ? 'sm:hidden' : undefined} />
              </VideoLink>
              <Details
                video={video}
                locale={locale}
                labels={labels}
                className={cn('-mt-1 mx-5', !single && 'sm:mx-3.5 md:mx-0')}
              />
            </article>
          </li>
        ))}
      </ul>

      {rest.length > 0 ? (
        <ul
          className="grid gap-x-5 gap-y-[18px] pt-8 md:grid-cols-3 md:gap-y-8 md:pt-12 lg:grid-cols-4"
          data-testid="tag-videos-rest"
        >
          {rest.map((video) => (
            <li key={video.id} className="min-w-0" data-testid={`tag-video-${video.id}`}>
              <article className="relative max-md:min-h-[84px] max-md:pl-[162px]">
                <VideoLink video={video} className="outline-offset-4">
                  <span
                    className={cn(
                      'top-0 left-0 block rounded-lg max-md:absolute max-md:w-[148px]',
                      ART_FOCUS,
                    )}
                  >
                    <VideoArt
                      videoId={video.id}
                      shape="wide"
                      size="sm"
                      accentColor={video.talent.color}
                    />
                  </span>
                  <h3 className="line-clamp-2 font-medium text-[15px] leading-normal transition-colors [overflow-wrap:anywhere] group-hover:text-accent motion-reduce:transition-none max-md:min-h-11 md:mt-2.5">
                    {video.title}
                  </h3>
                </VideoLink>
                <Details video={video} locale={locale} labels={labels} />
              </article>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Focus for a link with a picture that reaches its edges. The picture would cover the
 * link's own outline, so this one goes over it. It's inside the edges, which may be the
 * page's. The dark line inside it shows up on light pictures.
 */
function FocusRing({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-testid="tag-video-focus"
      className={cn(
        'pointer-events-none invisible absolute inset-0 border-4 border-page outline outline-2 outline-focus -outline-offset-2 group-focus-visible:visible forced-colors:border-[Canvas]',
        className,
      )}
    />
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

function TalentName({ talent }: { talent: TalentRef }) {
  return talent.href ? (
    <Link
      href={talent.href}
      className="focus-box inline-flex max-w-full transition-colors [overflow-wrap:anywhere] hover:text-accent motion-reduce:transition-none"
    >
      {talent.name}
    </Link>
  ) : (
    <span className="flex min-h-11 items-center [overflow-wrap:anywhere]">{talent.name}</span>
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
  return (
    <div className={cn('text-[13px] leading-normal', className)}>
      {video.coOwner ? (
        <div className="flex flex-wrap gap-x-4">
          <TalentName talent={video.talent} />
          <TalentName talent={video.coOwner} />
        </div>
      ) : (
        <TalentName talent={video.talent} />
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
