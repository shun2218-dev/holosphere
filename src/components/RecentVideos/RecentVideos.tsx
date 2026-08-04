import { MusicThumbnail } from '@/components/MusicThumbnail/MusicThumbnail';
import { CATEGORY_COLORS, CATEGORY_LABELS, primaryCategory } from '@/domain/tag/category-trends';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatMinutes } from '@/utils/format';

/**
 * The talent page's Recent Videos strip (epic #222, issue #226) — the newest
 * uploads with their thumbnails, so the page opens with *what the talent
 * actually made* rather than only aggregate charts.
 *
 * Thumbnails come from `MusicThumbnail`, which derives the image URL from the
 * video id (`i.ytimg.com/vi/<id>/hqdefault.jpg`) and swaps in a gradient
 * placeholder when YouTube serves nothing (deleted/private video). That means
 * **zero YouTube API quota** and no request-path fetching — the id is already
 * in the database.
 *
 * Deliberately **no view counts**: this is a "what's new" strip, not a
 * leaderboard (UI_SPEC's no-shaming rule). Each item shows title, date,
 * duration and its category — facts about the upload, not a judgement of it.
 *
 * A pure Server Component; each card links out to YouTube in a new tab. The
 * heading and the "{name}'s newest uploads" sub-line belong to the enclosing
 * `DashboardCard`, so this renders the strip only.
 */
export type RecentVideosLabels = Dictionary['talent']['recentVideos'];

export interface RecentVideoItem {
  /** YouTube video id — the thumbnail is derived from it. */
  id: string;
  title: string;
  /** ISO-8601. */
  startedAt: string;
  durationMin: number;
  /** Canonical tags; the first known category drives the badge. */
  tags: string[];
}

export interface RecentVideosProps {
  videos: RecentVideoItem[];
  /** Talent brand color — tints the thumbnail fallback. */
  talentColor?: string;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: RecentVideosLabels;
  /** Active locale — drives `Intl` date formatting. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: RecentVideosLabels = {
  heading: 'Recent videos',
  sub: "{name}'s newest uploads.",
  empty: 'No uploads recorded yet — check back as the dataset fills in.',
  watchAria: 'Watch “{title}” on YouTube',
};

const DEFAULT_ACCENT = '#e879f9'; // fuchsia-400

function formatDate(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function RecentVideos({
  videos,
  talentColor = DEFAULT_ACCENT,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: RecentVideosProps) {
  if (videos.length === 0) {
    return (
      <p
        className="py-6 text-center text-sm text-white/50"
        data-testid="recent-videos-empty"
        data-empty="true"
      >
        {labels.empty}
      </p>
    );
  }

  return (
    <ul
      data-testid="recent-videos"
      className={cn('grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4', className)}
    >
      {videos.map((video) => {
        const category = primaryCategory(video);
        return (
          <li key={video.id}>
            <a
              href={`https://www.youtube.com/watch?v=${video.id}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={labels.watchAria.replace('{title}', video.title)}
              data-testid={`recent-video-${video.id}`}
              className="group flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] transition hover:border-white/20 hover:bg-white/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400 motion-reduce:transition-none"
            >
              {/* No `priority` here, unlike the music catalog's grid: that grid is
                  the first thing on its page, while this strip sits below the
                  breadcrumb, header, stat tiles and music teaser — off-screen on
                  load even at 1280×900. Preloading it would only compete with the
                  real LCP element for bandwidth. */}
              <MusicThumbnail videoId={video.id} accentColor={talentColor} />
              <span className="flex flex-1 flex-col gap-1.5 p-3">
                <span className="line-clamp-2 font-medium text-sm text-white/90 leading-snug group-hover:text-white">
                  {video.title}
                </span>
                <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 text-white/45 text-xs">
                  <span className="inline-flex items-center gap-1">
                    {/* The dot repeats the category the label already names — color is never the only channel. */}
                    <span
                      aria-hidden="true"
                      className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: CATEGORY_COLORS[category] }}
                    />
                    {CATEGORY_LABELS[category]}
                  </span>
                  <time dateTime={video.startedAt}>{formatDate(video.startedAt, locale)}</time>
                  <span>{formatMinutes(video.durationMin)}</span>
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
