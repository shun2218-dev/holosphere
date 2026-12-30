import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import { cn } from '@/utils/cn';

export interface TalentGroupHeaderProps {
  /** The unit or generation: 「アソビ★まわり隊！」. */
  heading: string;
  /** Already formatted: 「hololive JP・2026年9月デビューの4人」. Empty for none. */
  summary: string;
  /** The filter, and the link that removes it: 「アソビ★まわり隊！ 4人」, with an × after it. */
  clear: { label: string; hint: string; href: string };
  /** Their whole branch: 「JPの49人をすべて見る」. */
  branch: { label: string; href: string };
  className?: string;
}

const CHIP =
  'inline-flex min-h-11 items-center gap-3 px-4 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

/**
 * The top of `/talents?group=…` (#427): where the unit name on a talent's page
 * leads. The unit's name, how many there are, a way to remove the filter and a way
 * to their whole branch. Replaces the search and the branch tabs while it is on;
 * the cards below are the directory's own. As big as a branch's heading: the page's title
 * is above it (#641).
 */
export function TalentGroupHeader({
  heading,
  summary,
  clear,
  branch,
  className,
}: TalentGroupHeaderProps) {
  return (
    <div className={className} data-testid="talent-group-header">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h2 className="break-keep font-light text-[28px] leading-[1.3] tracking-[-0.03em] [overflow-wrap:anywhere] md:text-4xl">
          {heading}
        </h2>
        {summary ? <p className="text-muted text-sm md:text-[15px]">{summary}</p> : null}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          href={clear.href}
          data-testid="talent-group-clear"
          className={cn(CHIP, 'bg-accent font-medium text-on-accent')}
        >
          {clear.label}
          <Icon name="close" size="sm" />
          <span className="sr-only"> — {clear.hint}</span>
        </Link>
        <Link
          href={branch.href}
          data-testid="talent-group-branch"
          className={cn(CHIP, 'bg-white/10 hover:text-accent')}
        >
          {branch.label}
        </Link>
      </div>
    </div>
  );
}
