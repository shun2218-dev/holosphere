import { VideoArt } from '@/components/VideoArt/VideoArt';
import { primaryCategory } from '@/domain/tag/category-trends';
import type { StreamCategory } from '@/domain/tag/tags';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatDuration } from '@/utils/format';

/**
 * A talent's newest videos (#226, redrawn in #388): pictures in a grid like the
 * music page, each with its title and 「{kind}・{date}・{length}」.
 *
 * The pictures come from the video id (`VideoArt`), so there is no YouTube API call
 * and nothing is fetched while the page renders.
 *
 * No view counts: this says what is new, it isn't a ranking (UI_SPEC's no-shaming
 * rule). Six on wider screens (3 × 2), four on phones (2 × 2).
 */
export type RecentVideosLabels = Dictionary['talent']['recentVideos'];

export interface RecentVideoItem {
  /** YouTube video id — the picture comes from it. */
  id: string;
  title: string;
  /** ISO-8601. */
  startedAt: string;
  /** 0 or less when the length isn't known: it is left out. */
  durationMin: number;
  /** Canonical tags; the first known category names its kind. */
  tags: string[];
}

export interface RecentVideosProps {
  /** Newest first. Only the first six are shown. */
  videos: readonly RecentVideoItem[];
  /** The id of the `h2`, for the section's `aria-labelledby`. */
  headingId: string;
  labels: RecentVideosLabels;
  /** The name of each kind, in the page's language. */
  categoryLabels: Record<StreamCategory, string>;
  locale: Locale;
  className?: string;
}

/** Six on wider screens, four on phones. */
const SHOWN = 6;
const SHOWN_ON_PHONES = 4;

/** Japanese time, like the rest of the site's dates for hololive. */
const TIME_ZONE = 'Asia/Tokyo';

function yearOf(iso: string): string {
  return new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: TIME_ZONE }).format(
    new Date(iso),
  );
}

/**
 * Month and day. The year too when it isn't the newest video's year, so an old
 * video never looks recent. Compared with the newest video, not today, so the
 * cached page doesn't change at New Year.
 */
function formatDate(iso: string, newestYear: string | null, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const withYear = yearOf(iso) !== newestYear;
  return new Intl.DateTimeFormat(locale, {
    year: withYear ? 'numeric' : undefined,
    month: locale === 'ja' ? 'long' : 'short',
    day: 'numeric',
    timeZone: TIME_ZONE,
  }).format(date);
}

export function RecentVideos({
  videos,
  headingId,
  labels,
  categoryLabels,
  locale,
  className,
}: RecentVideosProps) {
  const shown = videos.slice(0, SHOWN);
  const newest = shown[0] && !Number.isNaN(Date.parse(shown[0].startedAt)) ? shown[0] : null;
  const newestYear = newest ? yearOf(newest.startedAt) : null;

  return (
    <div className={className} data-testid="recent-videos-section">
      <h2
        id={headingId}
        className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
      >
        {labels.heading}
      </h2>
      {shown.length === 0 ? (
        <p className="mt-4 text-muted text-sm" data-testid="recent-videos-empty">
          {labels.empty}
        </p>
      ) : (
        <ul
          data-testid="recent-videos"
          className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5 md:mt-5 md:grid-cols-3 md:gap-x-5 md:gap-y-7"
        >
          {shown.map((video, index) => {
            const meta = [
              categoryLabels[primaryCategory(video)],
              formatDate(video.startedAt, newestYear, locale),
              video.durationMin > 0 ? formatDuration(video.durationMin, locale) : null,
            ].filter((part): part is string => part !== null);
            return (
              <li
                key={video.id}
                className={cn('min-w-0', index >= SHOWN_ON_PHONES && 'hidden md:block')}
              >
                <a
                  href={`https://www.youtube.com/watch?v=${video.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={labels.watchAria.replace('{title}', video.title)}
                  data-testid={`recent-video-${video.id}`}
                  className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
                >
                  <VideoArt videoId={video.id} shape="wide" size="sm" />
                  <span className="mt-2 block line-clamp-2 text-[13px] leading-normal [overflow-wrap:anywhere] transition-colors group-hover:text-accent motion-reduce:transition-none md:mt-2.5 md:text-base">
                    {video.title}
                  </span>
                  <span className="block text-muted text-xs tabular-nums md:text-[13px]">
                    {meta.map((part, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: the parts never move.
                      <span key={i}>
                        {i > 0 ? labels.separator : null}
                        {i === 1 ? <time dateTime={video.startedAt}>{part}</time> : part}
                      </span>
                    ))}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
