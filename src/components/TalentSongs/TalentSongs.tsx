import { VideoArt } from '@/components/VideoArt/VideoArt';
import { formatMusicDate, MusicStat } from '@/components/VideoCard/VideoCard';
import type { HighlightVideo } from '@/domain/talent/music-highlights';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

export interface TalentSongsProps {
  /** Unique on the page; also the test id. */
  id: string;
  heading: string;
  videos: readonly HighlightVideo[];
  /** `three` is one large picture per row on phones; `four` is two. */
  columns: 'three' | 'four';
  locale: Locale;
  labels: Pick<Dictionary['music']['card'], 'views' | 'statHidden'>;
}

/** A few of one talent's own songs. Hidden when there are none. */
export function TalentSongs({ id, heading, videos, columns, locale, labels }: TalentSongsProps) {
  if (videos.length === 0) return null;
  return (
    <section aria-labelledby={id} data-testid={id}>
      <h2 id={id} className="font-light text-2xl tracking-[-0.02em]">
        {heading}
      </h2>
      <ul
        className={cn(
          'mt-5 grid gap-x-5 gap-y-6',
          columns === 'three' ? 'md:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4',
        )}
      >
        {videos.map((video) => (
          <li key={video.id} className="min-w-0">
            <a
              href={`https://www.youtube.com/watch?v=${video.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
            >
              <VideoArt videoId={video.id} shape="wide" size="lg" />
              <span className="mt-2.5 line-clamp-2 font-medium leading-normal transition-colors group-hover:text-accent motion-reduce:transition-none">
                {video.title}
              </span>
              <span className="flex flex-wrap gap-x-2.5 text-[13px] text-muted tabular-nums">
                <span>{formatMusicDate(video.startedAt, locale)}</span>
                <MusicStat
                  label={labels.views}
                  value={video.viewCount}
                  hiddenLabel={labels.statHidden}
                  locale={locale}
                  testId={`${id}-views-${video.id}`}
                />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
