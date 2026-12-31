import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { SummaryText } from '@/components/ui/SummaryText';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import type { Summary } from '@/domain/summary/summary';
import { watchUrl } from '@/domain/view/refs';
import { cn } from '@/utils/cn';
import { displayTitleClass } from '@/utils/display-title';

export interface SongHeroProps {
  name: string;
  summary: Summary;
  /** The picture of the video that `watch` opens. */
  art: { videoId: string; vertical: boolean } | null;
  watch: { videoId: string; label: string } | null;
  back: { href: string; label: string; navLabel: string };
}

/**
 * The top of a song's page: its name, what the page holds, and one video with its picture
 * (`pickSongHero`, #616). The picture is decorative: the button and the list below name the
 * video. Without a file it is the usual placeholder.
 */
export function SongHero({ name, summary, art, watch, back }: SongHeroProps) {
  return (
    <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:gap-12">
      <header className="flex min-w-0 flex-1 flex-col items-start">
        <Breadcrumb
          href={back.href}
          label={back.label}
          navLabel={back.navLabel}
          testId="back-to-music"
        />
        <h1
          className={cn(
            'mt-5 font-light text-accent [overflow-wrap:anywhere]',
            displayTitleClass(name),
          )}
          data-testid="song-hub-title"
        >
          {name}
        </h1>
        {/* What the page holds, in place of the counts (#445): 16px on a phone, 18px from
            lg, at most 30em wide. */}
        <p className="mt-5 max-w-[30em] leading-[1.7] lg:text-lg" data-testid="song-hub-summary">
          <SummaryText summary={summary} />
        </p>
        {watch ? (
          <a
            href={watchUrl(watch.videoId)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="song-watch"
            // The padding is for a long name, on two lines.
            className="mt-6 inline-flex min-h-12 items-center bg-accent px-6 py-2 font-medium text-on-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
          >
            {watch.label}
          </a>
        ) : null}
      </header>
      <div className="w-full shrink-0 lg:w-[60%]">
        {art ? (
          <div
            aria-hidden="true"
            data-testid="song-hero-art"
            className={cn('w-full', art.vertical && 'max-w-[300px] lg:max-w-[400px]')}
          >
            <VideoArt
              videoId={art.videoId}
              shape={art.vertical ? 'tall' : 'wide'}
              size="lg"
              eager
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
