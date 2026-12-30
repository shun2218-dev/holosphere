import Link from 'next/link';

import { BranchPeople, type BranchPerson } from '@/components/BranchPeople/BranchPeople';
import { BranchSection } from '@/components/BranchSection/BranchSection';
import type { Dictionary } from '@/i18n/types';

export interface BranchGroupItem {
  id: string;
  /** Without the branch, which is the page's title: 「0期生」. */
  name: string;
  /** The year it debuted. */
  year: string;
  /** The group's list on `/talents`. */
  href: string;
  /** Its active members, by debut. Someone in two groups is in both (#654). */
  members: readonly BranchPerson[];
}

export interface BranchGroupsProps {
  /** In roster order. */
  groups: readonly BranchGroupItem[];
  labels: Dictionary['branch']['groups'];
}

/**
 * 「グループ」, the main part of a branch's page (#651): each group with the year it debuted
 * and its active members. In one row on a wide screen; below `lg` the members go under it.
 *
 * With no group it shows nothing: the page says that the branch has nobody.
 */
export function BranchGroups({ groups, labels }: BranchGroupsProps) {
  if (groups.length === 0) return null;
  return (
    <BranchSection first id="groups" heading={labels.heading} note={labels.note}>
      <ul>
        {groups.map(({ id, name, year, href, members }) => (
          <li
            key={id}
            data-testid={`branch-group-${id}`}
            className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2.5 border-line border-t py-4 lg:grid-cols-[110px_270px_minmax(0,1fr)] lg:gap-0 lg:py-[22px]"
          >
            <span className="font-light text-base text-muted tabular-nums md:text-[1.25rem]">
              {year}
            </span>
            <h3
              id={`group-${id}`}
              className="min-w-0 font-light text-[1.375rem] leading-[1.45] tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[1.75rem] lg:pr-4"
            >
              <Link
                href={href}
                className="relative decoration-1 underline-offset-[6px] after:absolute after:-inset-y-1.5 after:inset-x-0 hover:text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
              >
                {name}
              </Link>
            </h3>
            <div className="col-span-full lg:col-span-1 lg:self-start">
              <BranchPeople people={members} labelledBy={`group-${id}`} />
            </div>
          </li>
        ))}
      </ul>
    </BranchSection>
  );
}
