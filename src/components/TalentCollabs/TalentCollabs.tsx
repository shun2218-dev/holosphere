import Link from 'next/link';
import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { AffiliationText } from '@/components/ui/AffiliationText';
import { Icon } from '@/components/ui/Icon';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentPairPath } from '@/domain/talent/talent-url';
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
  /**
   * How many collabs the two were both in (回): one per event however many channels
   * streamed it, Shorts left out (#426, `collab-sessions.ts`).
   */
  sessions: number;
  /** The same picture as on `/talents`. Leave out when they have none. */
  picture?: TalentAvatarProps['picture'];
}

export interface TalentCollabsProps {
  /** Whose page this is: each partner links to the two's streams (#400). */
  talentId: string;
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
 * own colour, their generation and how many collabs the two were both in (回, #426).
 * Each one links to the videos the two were both in (#400); that page links to theirs.
 * Tiles on wider screens, a list on phones. With none, it says so (#529).
 */
export function TalentCollabs({
  talentId,
  collabs,
  headingId,
  labels,
  locale,
  className,
}: TalentCollabsProps) {
  const title = (
    <h2
      id={headingId}
      className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
    >
      {/* The long heading doesn't fit on one line of a phone. */}
      <span className="sm:hidden">{labels.headingShort}</span>
      <span className="hidden sm:inline">{labels.heading}</span>
    </h2>
  );
  if (collabs.length === 0) {
    return (
      <div className={className} data-testid="talent-collabs">
        {title}
        <p className="mt-4 text-muted text-sm" data-testid="talent-collabs-empty">
          {labels.empty}
        </p>
      </div>
    );
  }
  const number = new Intl.NumberFormat(locale);
  const countOf = (collab: TalentCollab) =>
    fillTemplate(collab.sessions === 1 ? labels.countOne : labels.countOther, {
      count: number.format(collab.sessions),
    });
  const nameStyle = (collab: TalentCollab) => ({
    color: talentNameColor(collab.color) ?? undefined,
  });
  const linkClass =
    'group outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

  return (
    <div className={className} data-testid="talent-collabs">
      {title}
      <p className="mt-1 text-muted text-xs sm:mt-1.5 sm:text-[13px]">
        <span className="sm:hidden">{labels.subPhone}</span>
        <span className="hidden sm:inline">{labels.sub}</span>
      </p>

      <ul className="mt-5 hidden grid-cols-4 gap-x-5 gap-y-7 sm:grid" data-testid="collab-tiles">
        {collabs.slice(0, TILES).map((collab) => (
          <li key={collab.id} className="min-w-0">
            <Link
              href={talentPairPath(locale, talentId, collab.id)}
              data-testid={`collaborator-${collab.id}`}
              className={cn(linkClass, 'block')}
            >
              <TalentAvatar picture={collab.picture} color={collab.color} size="tile" />
              <span
                className="mt-2.5 block break-keep font-light text-lg leading-snug decoration-1 underline-offset-4 [overflow-wrap:anywhere] group-hover:underline"
                style={nameStyle(collab)}
              >
                {collab.name}
              </span>
              <span className="block text-[13px] text-muted tabular-nums">
                {collab.generation ? (
                  <>
                    <AffiliationText label={collab.generation} />
                    {labels.separator}
                  </>
                ) : null}
                {countOf(collab)}
              </span>
              <span className="mt-0.5 block text-[13px] underline decoration-white/60 underline-offset-4 group-hover:text-accent">
                {labels.pairLink}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <ul className="mt-2 sm:hidden" data-testid="collab-rows">
        {collabs.slice(0, ROWS).map((collab) => (
          <li key={collab.id} className="border-white/14 border-t">
            <Link
              href={talentPairPath(locale, talentId, collab.id)}
              data-testid={`collaborator-row-${collab.id}`}
              className={cn(linkClass, 'flex items-center gap-3.5 py-2')}
            >
              <TalentAvatar picture={collab.picture} color={collab.color} size="row" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  className="break-keep font-light text-[17px] leading-snug [overflow-wrap:anywhere] group-hover:underline"
                  style={nameStyle(collab)}
                >
                  {collab.name}
                </span>
                {collab.generation ? (
                  <span className="text-muted text-xs">
                    <AffiliationText label={collab.generation} />
                  </span>
                ) : null}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm tabular-nums">
                {countOf(collab)}
                <Icon name="caret-right" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
