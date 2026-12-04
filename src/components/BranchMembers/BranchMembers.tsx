import type { ReactNode } from 'react';

import { TalentChip } from '@/components/TalentChip/TalentChip';
import { DashboardCard } from '@/components/ui/DashboardCard';
import type { TalentRef } from '@/domain/view/refs';

/** One row: the talent, and their generation or unit in the page's language. */
export interface BranchMemberItem {
  talent: TalentRef;
  generation: string;
}

export interface BranchMembersProps {
  /** The card's heading, such as 「所属タレント」 or 「卒業・活動終了 6人」. */
  heading: ReactNode;
  sub?: ReactNode;
  /** The list's accessible name. */
  ariaLabel: string;
  /** In roster order: never by a metric. */
  members: readonly BranchMemberItem[];
  'data-testid': string;
}

/**
 * One list of people on a branch page (`/branches/[branch]`): the active members,
 * or the people who graduated or ended their activities (#429). Both look the
 * same, as the sections on `/talents` do; only the heading tells them apart. With
 * nobody in it, it shows nothing, so a branch with no graduates has no hollow card.
 *
 * **No-shaming:** a row is the talent and their generation, with no metric.
 */
export function BranchMembers({
  heading,
  sub,
  ariaLabel,
  members,
  'data-testid': testId,
}: BranchMembersProps) {
  if (members.length === 0) return null;
  return (
    <DashboardCard padding="sm" heading={heading} sub={sub}>
      <ul
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
        aria-label={ariaLabel}
        data-testid={testId}
      >
        {members.map((member) => (
          <li key={member.talent.id} className="flex flex-wrap items-center gap-x-2">
            <TalentChip size="sm" className="min-w-0 flex-1" talent={member.talent} />
            <span className="ml-auto shrink-0 text-xs text-muted">{member.generation}</span>
          </li>
        ))}
      </ul>
    </DashboardCard>
  );
}

/** A heading with a muted count after it, like the sections on `/talents`. */
export function headingWithCount(heading: string, count: string): ReactNode {
  return (
    <>
      {heading}{' '}
      <span className="ml-1 font-normal text-[15px] text-muted tracking-normal">{count}</span>
    </>
  );
}
