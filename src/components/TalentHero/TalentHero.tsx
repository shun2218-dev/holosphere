import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';

import { SectionLink } from '@/components/SectionLink/SectionLink';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { Icon } from '@/components/ui/Icon';
import { SummaryText } from '@/components/ui/SummaryText';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import type { Summary } from '@/domain/summary/summary';
import type { ArtworkCrop } from '@/domain/video/artwork';
import { cn } from '@/utils/cn';
import { displayTitleClass } from '@/utils/display-title';

export interface TalentHeroProps {
  name: string;
  /**
   * Who they are, in a sentence or two (#445): their branch and unit (links, as
   * before), their debut, what they mostly stream and who with
   * (`buildTalentSummary`).
   */
  intro: Summary;
  /**
   * How the count in `intro` is made, in small text right under it: for two talents on
   * one channel, that they aren't each other's collab partner (#541).
   */
  introNote?: string | null;
  /**
   * Already formatted, with the fes.: "Official penlight: Pink (hololive 7th fes.)".
   * Null when there is no official colour.
   */
  penlight: string | null;
  /**
   * Already formatted: 「次の記念日　誕生日、6月13日（あと192日）」. Null when there is
   * nothing to celebrate within a year.
   */
  celebration?: string | null;
  /**
   * Under the celebration, on the English site: when that day in Japan starts on the
   * viewer's clock (`CelebrationLocalTime`, #431). Filled in by the browser.
   */
  celebrationLocal?: ReactNode;
  /** `navLabel` names the landmark for screen readers. */
  back: { label: string; href: string; navLabel: string };
  /**
   * Their songs: the music page, or `#songs` on this page for someone who so far only
   * sings in karaoke streams (#427). Null when they sing nowhere.
   */
  songs: { label: string; href: string } | null;
  /**
   * Their YouTube channel, opened in a new tab. An outline button beside the songs
   * button, or the main button when there are no songs. Null with no channel id.
   */
  channel?: {
    label: string;
    /** 「YouTube」: beside the songs button on a phone. */
    shortLabel: string;
    href: string;
    newTab: string;
  } | null;
  /** Their X accounts, under the buttons: the main one, then a second one if they have it. */
  x?: {
    accounts: readonly { handle: string; href: string; note?: string }[];
    newTab: string;
  } | null;
  /** Two vertical pictures, one picture, or none. */
  art: readonly { videoId: string; vertical: boolean }[];
  /**
   * Their `/talents` picture, large, for someone with no art yet. First on a phone,
   * where it is all there is to look at.
   */
  portrait?: { videoId: string; crop: ArtworkCrop } | null;
  /** Shown above the buttons below `lg` only: the numbers, on a phone. */
  stats?: ReactNode;
}

const BUTTON =
  'inline-flex min-h-12 items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

const SONGS_BUTTON = cn(BUTTON, 'bg-accent px-[26px] font-medium text-on-accent');

/**
 * A talent's name beside their own artwork. Render it first in `PageContainer`:
 * it cancels that container's padding, so the pictures reach the nav and the edge.
 * The pictures are decorative.
 */
export function TalentHero({
  name,
  intro,
  introNote = null,
  penlight,
  celebration = null,
  celebrationLocal = null,
  back,
  songs,
  channel = null,
  x = null,
  art,
  portrait = null,
  stats,
}: TalentHeroProps) {
  const isPair = art.length > 1;
  const isWide = art.length === 1 && !art[0].vertical;
  return (
    <div
      data-testid="talent-hero"
      className="-mx-5 -mt-8 sm:-mt-12 md:-mx-10 flex flex-col lg:flex-row lg:justify-between"
    >
      <header className="flex min-w-0 flex-1 flex-col items-start justify-between gap-10 px-5 pt-4 pb-7 md:px-10 lg:pb-12">
        <Breadcrumb
          href={back.href}
          label={back.label}
          navLabel={back.navLabel}
          testId="back-to-talents"
        />
        <div className="min-w-0 max-w-full">
          <h1
            className={cn(
              // Breaks after 「・」 or a space, and inside a word only if it must.
              'break-keep font-light text-accent [overflow-wrap:anywhere]',
              displayTitleClass(name, 'talent'),
            )}
          >
            {name.split(/(?<=・)/).map((part, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts never move.
              <Fragment key={index}>
                {index > 0 ? <wbr /> : null}
                {part}
              </Fragment>
            ))}
          </h1>
          {/* 16px on a phone, 18px from lg, at most 34em wide (HU-talent boards). */}
          <p data-testid="talent-intro" className="mt-4 max-w-[34em] leading-[1.7] lg:text-lg">
            <SummaryText summary={intro} />
          </p>
          {introNote ? (
            <p
              data-testid="talent-intro-note"
              className="mt-2 max-w-[34em] text-muted text-sm leading-[1.7]"
            >
              {introNote}
            </p>
          ) : null}
          {penlight ? (
            <p
              data-testid="talent-penlight"
              className="mt-2 break-keep text-muted text-sm [overflow-wrap:anywhere]"
            >
              {penlight}
            </p>
          ) : null}
          {celebration ? (
            <p
              data-testid="talent-celebration"
              // Reads as the penlight line's second line, as in the design.
              className={cn(
                'break-keep text-muted text-sm leading-[1.8] [overflow-wrap:anywhere]',
                penlight ? 'mt-0.5' : 'mt-2',
              )}
            >
              {celebration}
              {celebrationLocal}
            </p>
          ) : null}
          {stats ? <div className="mt-5 lg:hidden">{stats}</div> : null}
          {songs || channel ? (
            <div className="mt-6 flex flex-wrap gap-3">
              {songs?.href.startsWith('#') ? (
                // A section of this page: scroll there, not Next's instant jump (#548).
                <SectionLink
                  section={songs.href.slice(1)}
                  data-testid="talent-songs-link"
                  className={SONGS_BUTTON}
                >
                  {songs.label}
                </SectionLink>
              ) : songs ? (
                <Link href={songs.href} data-testid="talent-songs-link" className={SONGS_BUTTON}>
                  {songs.label}
                </Link>
              ) : null}
              {channel ? (
                <a
                  href={channel.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="talent-channel-link"
                  className={cn(
                    BUTTON,
                    songs
                      ? // Both buttons fit on one line on a phone.
                        'px-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.5)] sm:px-[22px]'
                      : 'bg-accent px-[26px] font-medium text-on-accent',
                  )}
                >
                  <BrandLogo name={songs ? 'youtube' : 'youtube-black'} className="mr-2.5" />
                  {songs ? (
                    <>
                      <span className="sm:hidden">{channel.shortLabel}</span>
                      <span className="max-sm:hidden">{channel.label}</span>
                    </>
                  ) : (
                    channel.label
                  )}
                  <Icon name="arrow-up-right" className="ml-1.5" />
                  <span className="sr-only">{channel.newTab}</span>
                </a>
              ) : null}
            </div>
          ) : null}
          {x ? (
            <ul data-testid="talent-x" className="mt-2 flex flex-wrap gap-x-7">
              {x.accounts.map(({ handle, href, note }) => (
                <li key={handle}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    <BrandLogo name="x" />
                    <span className="sr-only">X </span>
                    <span className="underline decoration-white/40 underline-offset-4">
                      @{handle}
                    </span>{' '}
                    {note ? <span className="text-muted text-sm">{note}</span> : null}
                    <span className="sr-only">{x.newTab}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </header>
      {art.length === 0 && portrait ? (
        <div
          aria-hidden="true"
          data-testid="talent-hero-portrait"
          className="order-first w-full shrink-0 lg:order-none lg:w-[36%] xl:w-[450px]"
        >
          <VideoArt
            videoId={portrait.videoId}
            shape="portrait"
            crop={portrait.crop}
            size="lg"
            eager
          />
        </div>
      ) : null}
      {art.length > 0 ? (
        <div
          aria-hidden="true"
          data-testid="talent-hero-art"
          className={cn(
            'flex shrink-0',
            // 670 × 600 at full width: exactly two vertical pictures.
            isPair &&
              'aspect-[67/60] w-full sm:max-w-[560px] lg:w-[44%] xl:w-[670px] xl:max-w-none',
            isWide && 'aspect-video w-full self-center lg:w-[44%] xl:w-[670px]',
            !isPair && !isWide && 'ml-5 aspect-[67/120] w-1/2 max-w-[335px] md:ml-10 lg:ml-0',
          )}
        >
          {art.map((picture) => (
            <span key={picture.videoId} className="relative block flex-1 overflow-hidden">
              <VideoArt videoId={picture.videoId} shape="fill" size="lg" eager />
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
