import Link from 'next/link';
import { Fragment } from 'react';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { talentNameColor, talentTheme } from '@/domain/talent/talent-theme';
import type { ArtworkCrop } from '@/domain/video/artwork';
import { cn } from '@/utils/cn';

export interface TalentCardData {
  id: string;
  /** In the page's language. */
  name: string;
  /** Its name, in the page's language. */
  generation: string;
  /** Their colour (hex). */
  color: string;
}

export interface TalentCardProps {
  talent: TalentCardData;
  /** Their page (`talentPath`), built by the page. */
  href: string;
  /** Leave out when the talent has no picture yet. */
  picture?: { videoId: string; crop: ArtworkCrop };
  /** Load the picture straight away: only for the first rows. */
  eager?: boolean;
}

/** Eight or more wide letters in a row, such as 「ブラッドフレイム」. */
const LONG_PART = /[\u0080-\uffff]{8}/;

/** Seven, such as 「ローゼンタール」: too long only below 360px. */
const FAIRLY_LONG_PART = /[\u0080-\uffff]{7}/;

/**
 * One talent on `/talents`: their picture, name and generation, all one link. It
 * shows no number, because the list isn't a ranking. The picture is decorative, so
 * screen readers hear the name once. From `md` the name starts at the picture's edge, which
 * is the page's; below that the picture reaches the edge of the screen, so it doesn't.
 */
export function TalentCard({ talent, href, picture, eager = false }: TalentCardProps) {
  const nameParts = talent.name.split(/(?<=・)/);
  // In a narrow column, a long part would leave its last letter alone on the next line.
  const hasPart = (pattern: RegExp) =>
    nameParts.some((part) => pattern.test(part.replace('・', '')));
  const isLong = hasPart(LONG_PART);
  const isFairlyLong = !isLong && hasPart(FAIRLY_LONG_PART);
  const panel = <ColourPanel color={talent.color} />;

  return (
    <Link
      href={href}
      data-testid={`talent-card-${talent.id}`}
      // Two lines, drawn over the picture: one light, one dark, so one always shows.
      // They're on `::after`, because the picture would cover the link's own outline.
      // Forced colours drop shadows, so there they are an outline and a border instead.
      className="group relative block min-w-0 outline-none focus-visible:after:pointer-events-none focus-visible:after:absolute focus-visible:after:inset-0 focus-visible:after:shadow-[inset_0_0_0_2px_var(--hs-focus,var(--hs-accent)),inset_0_0_0_4px_var(--hs-page)] forced-colors:focus-visible:after:border-4 forced-colors:focus-visible:after:border-[Canvas] forced-colors:focus-visible:after:outline-2 forced-colors:focus-visible:after:outline-[CanvasText] forced-colors:focus-visible:after:-outline-offset-2"
    >
      {picture ? (
        <VideoArt
          videoId={picture.videoId}
          shape="portrait"
          crop={picture.crop}
          size="lg"
          eager={eager}
          fallback={panel}
        />
      ) : (
        <span className="relative block aspect-square sm:aspect-[3/4]">{panel}</span>
      )}
      <span className="block pt-[7px] pr-1 pl-2 sm:pt-3 sm:pr-2 sm:pl-3.5 md:pl-0">
        <span
          className={cn(
            // Breaks after 「・」 or a space, and inside a word only if it must.
            'block break-keep leading-[1.3] tracking-[-0.03em] decoration-1 underline-offset-[5px] [overflow-wrap:anywhere] group-hover:underline sm:font-light xl:text-[22px]',
            isLong ? 'text-[min(15px,3.8vw)] sm:text-base md:text-lg' : 'text-base sm:text-lg',
            isFairlyLong && 'max-[360px]:text-[13px]',
          )}
          style={{ color: talentNameColor(talent.color) ?? undefined }}
        >
          <BreakBetween parts={nameParts} />
        </span>{' '}
        {/* Like the name, but it can break after 「★」, and between two groups (#654). */}
        <span className="mt-0.5 block break-keep text-[13px] text-muted leading-normal [overflow-wrap:anywhere]">
          <BreakBetween parts={talent.generation.split(/(?<=[★・])/)} />
        </span>
      </span>
    </Link>
  );
}

/** Text that can also break between its parts. */
function BreakBetween({ parts }: { parts: readonly string[] }) {
  return parts.map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts never move.
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}

/** Stands in for a picture: only the talent's colour, never a letter or an outline. */
function ColourPanel({ color }: { color: string }) {
  const theme = talentTheme(color);
  const base = theme?.base ?? 'var(--hs-page)';
  const glow = theme?.accent ?? 'var(--hs-accent)';
  return (
    <span
      aria-hidden="true"
      data-testid="talent-colour-panel"
      className="absolute inset-0"
      style={{
        background: `linear-gradient(to top, color-mix(in oklab, ${glow} 48%, ${base}), ${base} 78%)`,
      }}
    />
  );
}
