import Link from 'next/link';

import type { BranchPerson } from '@/components/BranchPeople/BranchPeople';
import { BranchSection } from '@/components/BranchSection/BranchSection';
import { TalentAvatar } from '@/components/TalentAvatar/TalentAvatar';
import { talentNameColor } from '@/domain/talent/talent-theme';
import type { Dictionary } from '@/i18n/types';

export interface BranchCelebrationItem {
  person: BranchPerson;
  /** `YYYY-MM-DD` */
  day: string;
  /** 「1月4日」 */
  date: string;
  /** 「デビュー7周年」 */
  what: string;
}

export interface BranchCelebrationsProps {
  /** By date. */
  celebrations: readonly BranchCelebrationItem[];
  labels: Dictionary['branch']['celebrations'];
}

/**
 * The branch's birthdays and debut anniversaries of the next 30 days (#651), by date.
 *
 * With none it shows nothing, on purpose (#529): that is only how the calendar falls.
 */
export function BranchCelebrations({ celebrations, labels }: BranchCelebrationsProps) {
  if (celebrations.length === 0) return null;
  return (
    <BranchSection id="celebrations" heading={labels.heading} note={labels.note}>
      <ul>
        {celebrations.map(({ person, day, date, what }) => (
          <li
            key={`${person.id}-${day}`}
            className="grid grid-cols-[64px_44px_minmax(0,1fr)] items-center gap-x-2.5 border-line border-t py-3.5 md:grid-cols-[110px_56px_minmax(0,1fr)] md:gap-x-[18px]"
          >
            <time dateTime={day} className="text-muted text-sm tabular-nums md:text-base">
              {date}
            </time>
            <TalentAvatar picture={person.picture} color={person.color} size="squareFill" />
            <p className="flex flex-wrap gap-x-2.5 md:gap-x-[18px] md:text-[1.25rem]">
              <Link
                href={person.href}
                className="relative decoration-1 underline-offset-4 after:absolute after:-inset-y-2.5 after:inset-x-0 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                style={{ color: talentNameColor(person.color) ?? undefined }}
              >
                {person.name}
              </Link>{' '}
              <span>{what}</span>
            </p>
          </li>
        ))}
      </ul>
    </BranchSection>
  );
}
