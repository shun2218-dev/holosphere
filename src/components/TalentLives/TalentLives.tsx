import Link from 'next/link';

import { LiveRow, yearIfNew } from '@/components/LiveRow/LiveRow';
import { Icon } from '@/components/ui/Icon';
import type { LiveRowData } from '@/domain/view/live';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

export interface TalentLiveItem extends LiveRowData {
  /** The venue, or the cities they joined. */
  place: string;
  isGuest: boolean;
}

export interface TalentLivesProps {
  name: string;
  /** Every one to come, soonest first. */
  upcoming: readonly TalentLiveItem[];
  /** The newest past ones. */
  past: readonly TalentLiveItem[];
  /** All of theirs on `/lives`. */
  allHref: string;
  /** The id of the `h2`, for the section's `aria-labelledby`. */
  headingId: string;
  labels: Dictionary['talent']['lives'];
}

/**
 * A talent's lives (#505): what's to come, then the newest past ones. The only order is
 * the date, and nothing counts them or their songs.
 *
 * With none it shows nothing, on purpose (#529): most lives aren't their own, so
 * 「まだありません」 would read as something they lack. The page leaves the section out.
 */
export function TalentLives({
  name,
  upcoming,
  past,
  allHref,
  headingId,
  labels,
}: TalentLivesProps) {
  if (upcoming.length + past.length === 0) return null;
  return (
    <div data-testid="talent-lives">
      <h2
        id={headingId}
        className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
      >
        {labels.heading}
      </h2>
      <Group heading={labels.upcoming} lives={upcoming} guest={labels.guest} />
      <Group heading={labels.past} lives={past} guest={labels.guest} />
      <Link
        href={allHref}
        data-testid="talent-lives-all"
        className="mt-2 inline-block py-3 text-sm underline decoration-1 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
      >
        {fillTemplate(labels.all, { name })}
        {/* In the line, so it stays after the last word when a long name wraps. */}
        <Icon name="arrow-right" className="ml-1.5 align-[-0.125em]" />
      </Link>
    </div>
  );
}

function Group({
  heading,
  lives,
  guest,
}: {
  heading: string;
  lives: readonly TalentLiveItem[];
  guest: string;
}) {
  if (lives.length === 0) return null;
  return (
    <>
      <h3 className="mt-5 mb-2 text-base md:mt-7 md:text-lg">{heading}</h3>
      <ul>
        {lives.map((live, index) => (
          <LiveRow
            key={live.slug}
            live={live}
            year={yearIfNew(lives, index)}
            place={live.place}
            badge={live.isGuest ? guest : null}
            heading="h4"
          />
        ))}
      </ul>
    </>
  );
}
