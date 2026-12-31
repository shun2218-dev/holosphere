import type { ReactNode } from 'react';

import { SummaryText } from '@/components/ui/SummaryText';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import type { Summary } from '@/domain/summary/summary';
import type { ArtworkCrop } from '@/domain/video/artwork';
import { cn } from '@/utils/cn';

export interface TalentMusicHeaderProps {
  /** 「星街すいせいの歌」 */
  title: string;
  /** The page's `Breadcrumb`. */
  trail: ReactNode;
  /**
   * The number of songs, already formatted, and its unit: 「92」「本」. The same
   * number as the 歌 tab. Null when they have none.
   */
  count?: { value: string; unit: string } | null;
  /**
   * Their songs in a sentence or two, under the count (#445,
   * `buildTalentMusicSummary`): originals and covers, then the newest year's.
   */
  summary?: Summary | null;
  /** What the count leaves out and takes in. */
  note?: string | null;
  /** Their newest songs' pictures: four, two or one. */
  art: readonly string[];
  /** Their `/talents` picture, for someone with no songs yet. */
  portrait?: { videoId: string; crop: ArtworkCrop } | null;
}

/**
 * The top of a talent's music page (#428): the page's name and its one count,
 * beside their newest songs' pictures. Render it first in `PageContainer`: it
 * cancels that container's padding, so the pictures reach the nav and the edge.
 * The pictures are decorative.
 */
export function TalentMusicHeader({
  title,
  trail,
  count = null,
  summary = null,
  note = null,
  art,
  portrait = null,
}: TalentMusicHeaderProps) {
  return (
    <div
      data-testid="talent-music-header"
      className="relative -mx-5 -mt-8 sm:-mt-12 md:-mx-10 flex flex-col lg:flex-row lg:justify-between"
    >
      {/* Before the pictures on a phone, and beside them from lg. */}
      <div className="-order-2 px-5 md:px-10 lg:absolute lg:top-0 lg:right-[44%] lg:left-0 lg:pr-6 xl:right-[560px]">
        {trail}
      </div>
      <header className="min-w-0 flex-1 px-5 pt-6 md:px-10 lg:pt-15 lg:pb-8">
        <div className="min-w-0">
          <h1 className="break-keep font-light text-[40px] text-accent leading-[1.15] tracking-[-0.03em] [overflow-wrap:anywhere] md:text-[56px]">
            {title}
          </h1>
          {count ? (
            <p data-testid="talent-music-counts" className="mt-5">
              <span className="font-light text-[44px] leading-none tracking-[-0.03em] tabular-nums md:text-[52px]">
                <span data-testid="talent-music-count">{count.value}</span>
                <span className="ml-1 text-base tracking-normal">{count.unit}</span>
              </span>
            </p>
          ) : null}
          {summary && summary.length > 0 ? (
            <p
              data-testid="talent-music-summary"
              className="mt-4 max-w-[30em] text-[15px] leading-[1.8] lg:text-base"
            >
              <SummaryText summary={summary} />
            </p>
          ) : null}
          {note ? (
            <p className="mt-3 max-w-[36em] text-[13px] text-muted leading-[1.8]">{note}</p>
          ) : null}
        </div>
      </header>
      {art.length > 0 ? (
        <div
          aria-hidden="true"
          data-testid="talent-music-art"
          className={cn(
            // `content-start`: two rows of pictures touch each other beside a taller header.
            '-order-1 grid w-full shrink-0 content-start max-lg:mt-3.5 lg:order-none lg:w-[44%] xl:w-[560px]',
            art.length > 1 && 'grid-cols-2',
          )}
        >
          {art.map((videoId, index) => (
            <VideoArt key={videoId} videoId={videoId} shape="bleed" size="lg" eager={index < 2} />
          ))}
        </div>
      ) : null}
      {art.length === 0 && portrait ? (
        <div
          aria-hidden="true"
          data-testid="talent-music-portrait"
          className="-order-1 flex w-full shrink-0 justify-center py-8 lg:order-none lg:w-[36%] lg:py-10 xl:w-[400px]"
        >
          <div className="w-[200px] overflow-hidden rounded-xl lg:w-[260px]">
            <VideoArt
              videoId={portrait.videoId}
              shape="portrait"
              crop={portrait.crop}
              size="lg"
              eager
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
