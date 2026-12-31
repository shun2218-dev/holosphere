import { VideoArt } from '@/components/VideoArt/VideoArt';
import { watchUrl } from '@/domain/view/refs';
import { cn } from '@/utils/cn';

export interface SongStepView {
  videoId: string;
  title: string;
  /** Already formatted: 「2018年4月30日」. */
  date: string;
  /** 「はじめての歌」, or several joined: 「はじめての歌・いちばん見られている歌」. */
  label: string;
  /** Already formatted: 「1.9億回」. Null to leave it out. */
  views: string | null;
  /** Their most viewed song: its dot takes the accent. */
  highlight: boolean;
}

export interface SongStepsProps {
  /** 「歌のあゆみ」 */
  heading: string;
  steps: readonly SongStepView[];
  /** Said under the heading when there are no steps (#529). */
  empty: string;
}

/**
 * 歌のあゆみ (#428): a few turning points in a talent's songs, oldest first. Only
 * their own songs, and no ranks. Pictures in a row on a PC; a line of dots on a
 * phone. Each opens the video on YouTube. With no steps, it says so.
 */
export function SongSteps({ heading, steps, empty }: SongStepsProps) {
  const title = (
    <h2 id="song-steps-heading" className="font-light text-2xl tracking-[-0.02em]">
      {heading}
    </h2>
  );
  if (steps.length === 0) {
    return (
      <section aria-labelledby="song-steps-heading" data-testid="song-steps">
        {title}
        <p className="mt-4 text-muted text-sm" data-testid="song-steps-empty">
          {empty}
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby="song-steps-heading" data-testid="song-steps">
      {title}
      <ol className="relative mt-5 flex flex-col gap-5 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-white/20 before:content-[''] lg:grid lg:grid-cols-4 lg:gap-x-5 lg:before:hidden">
        {steps.map((step) => (
          <li key={step.videoId} className="relative min-w-0 pl-7 lg:pl-0">
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-2 left-0 h-[11px] w-[11px] rounded-full lg:hidden',
                step.highlight ? 'bg-accent' : 'bg-ink',
              )}
            />
            <a
              href={watchUrl(step.videoId)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`song-step-${step.videoId}`}
              className="group flex gap-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 lg:flex-col lg:gap-0"
            >
              <span className="w-[104px] shrink-0 lg:w-full">
                <VideoArt videoId={step.videoId} shape="wide" size="sm" />
              </span>
              <span className="flex min-w-0 flex-col text-[13px] leading-[1.6] lg:mt-2.5">
                <span className="tabular-nums">
                  {step.date}
                  <span className="max-lg:hidden">・</span>
                  <span className="text-accent max-lg:block">{step.label}</span>
                </span>
                <span className="mt-0.5 line-clamp-2 font-medium text-[15px] leading-normal transition-colors group-hover:text-accent motion-reduce:transition-none">
                  {step.title}
                </span>
                {step.views ? <span className="text-muted tabular-nums">{step.views}</span> : null}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
