import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { branchPath } from '@/domain/branch/branch-param';
import { BRANCH_LABELS, BRANCHES, type BranchId } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

export interface BranchSwitchProps {
  /** The branch whose page this is. */
  current: BranchId;
  locale: Locale;
  /** The nav's name for screen readers. */
  label: string;
}

/**
 * JP / EN / ID at the right end of a branch page's title row (#651). Text, not the
 * framed `ViewSwitch`: that one changes how the same things are shown, and these are three
 * pages. No numbers beside them, which would compare the branches.
 */
export function BranchSwitch({ current, locale, label }: BranchSwitchProps) {
  return (
    <nav aria-label={label} data-testid="branch-switch">
      <ul className="flex gap-x-5 text-base md:gap-x-7 md:text-[1.25rem]">
        {BRANCHES.map((branch) => {
          const isCurrent = branch === current;
          return (
            <li key={branch}>
              <Link
                href={branchPath(locale, branch)}
                aria-current={isCurrent ? 'page' : undefined}
                data-testid={`branch-switch-${branch}`}
                className={cn(
                  'focus-box flex',
                  isCurrent
                    ? 'text-accent after:absolute after:inset-x-0 after:bottom-1 after:h-px after:bg-accent'
                    : 'text-muted hover:text-ink',
                )}
              >
                {BRANCH_LABELS[branch]}
                <LinkPendingRing />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
