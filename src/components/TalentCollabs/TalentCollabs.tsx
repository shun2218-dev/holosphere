import Link from 'next/link';

import { ColourPanel } from '@/components/TalentCard/TalentCard';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentPath } from '@/domain/talent/talent-url';
import type { ArtworkCrop } from '@/domain/video/artwork';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface TalentCollab {
  /** `talents.id`. */
  id: string;
  /** In the page's language. */
  name: string;
  /** In the page's language. Null when it isn't known. */
  generation: string | null;
  /** Their colour (hex). */
  color: string;
  /** How many streams the two were both in. */
  sharedStreams: number;
  /** The same picture as on `/talents`. Leave out when they have none. */
  picture?: { videoId: string; crop: ArtworkCrop };
}

export interface TalentCollabsProps {
  /** Most first. */
  collabs: readonly TalentCollab[];
  /** The id of the `h2`, for the section's `aria-labelledby`. */
  headingId: string;
  labels: Dictionary['talent']['collabs'];
  locale: Locale;
  className?: string;
}

/** Tiles from `sm` (4 × 2), a list on phones. */
const TILES = 8;
const ROWS = 5;

/**
 * The talents someone streams with most (#388): their picture, their name in their
 * own colour, their generation and how many streams the two were both in. Each one
 * links to that talent's page. Tiles on wider screens, a list on phones. Renders
 * nothing when there are none, so the page can leave the section out.
 */
export function TalentCollabs({
  collabs,
  headingId,
  labels,
  locale,
  className,
}: TalentCollabsProps) {
  if (collabs.length === 0) return null;
  const number = new Intl.NumberFormat(locale);
  const countOf = (collab: TalentCollab) =>
    fillTemplate(collab.sharedStreams === 1 ? labels.countOne : labels.countOther, {
      count: number.format(collab.sharedStreams),
    });
  const nameStyle = (collab: TalentCollab) => ({
    color: talentNameColor(collab.color) ?? undefined,
  });
  const linkClass =
    'group outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

  return (
    <div className={className} data-testid="talent-collabs">
      <h2
        id={headingId}
        className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
      >
        {/* The long heading doesn't fit on one line of a phone. */}
        <span className="sm:hidden">{labels.headingShort}</span>
        <span className="hidden sm:inline">{labels.heading}</span>
      </h2>
      <p className="mt-1 text-muted text-xs sm:mt-1.5 sm:text-[13px]">{labels.sub}</p>

      <ul className="mt-5 hidden grid-cols-4 gap-x-5 gap-y-7 sm:grid" data-testid="collab-tiles">
        {collabs.slice(0, TILES).map((collab) => (
          <li key={collab.id} className="min-w-0">
            <Link
              href={talentPath(locale, collab.id)}
              data-testid={`collaborator-${collab.id}`}
              className={cn(linkClass, 'block')}
            >
              <Avatar collab={collab} shape="portrait" />
              <span
                className="mt-2.5 block break-keep font-light text-lg leading-snug decoration-1 underline-offset-4 [overflow-wrap:anywhere] group-hover:underline"
                style={nameStyle(collab)}
              >
                {collab.name}
              </span>
              <span className="block text-[13px] text-muted tabular-nums">
                {[collab.generation, countOf(collab)].filter(Boolean).join(labels.separator)}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <ul className="mt-2 sm:hidden" data-testid="collab-rows">
        {collabs.slice(0, ROWS).map((collab) => (
          <li key={collab.id} className="border-white/14 border-t">
            <Link
              href={talentPath(locale, collab.id)}
              data-testid={`collaborator-row-${collab.id}`}
              className={cn(linkClass, 'flex items-center gap-3.5 py-2')}
            >
              <Avatar collab={collab} shape="upright" className="w-12 shrink-0 rounded" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  className="break-keep font-light text-[17px] leading-snug [overflow-wrap:anywhere] group-hover:underline"
                  style={nameStyle(collab)}
                >
                  {collab.name}
                </span>
                {collab.generation ? (
                  <span className="text-muted text-xs">{collab.generation}</span>
                ) : null}
              </span>
              <span className="shrink-0 whitespace-nowrap text-sm tabular-nums">
                {countOf(collab)}
                <span aria-hidden="true"> ›</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Their picture, or their colour when they have none. Decorative: the link names them. */
function Avatar({
  collab,
  shape,
  className,
}: {
  collab: TalentCollab;
  shape: 'portrait' | 'upright';
  className?: string;
}) {
  const panel = <ColourPanel color={collab.color} />;
  if (!collab.picture) {
    return (
      <span className={cn('relative block aspect-[3/4] overflow-hidden', className)}>{panel}</span>
    );
  }
  return (
    <VideoArt
      videoId={collab.picture.videoId}
      shape={shape}
      crop={collab.picture.crop}
      size="lg"
      fallback={panel}
      className={className}
    />
  );
}
