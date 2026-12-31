import Link from 'next/link';
import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

import { Icon } from './Icon';

export interface FacetChipProps {
  href: string;
  selected: boolean;
  selectedHint: string;
  testId: string;
  /** `false` keeps the scroll position, for chips far down a page. */
  scroll?: boolean;
  children: ReactNode;
}

/**
 * One toggle chip: a plain `<Link>` whose selected state is conveyed by
 * `aria-current`, a check icon, and an sr-only hint (never colour alone).
 */
export function FacetChip({
  href,
  selected,
  selectedHint,
  testId,
  scroll,
  children,
}: FacetChipProps) {
  return (
    <Link
      href={href}
      scroll={scroll}
      aria-current={selected ? 'true' : undefined}
      data-testid={testId}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 px-4 text-sm tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 motion-reduce:transition-none',
        selected ? 'bg-accent font-medium text-on-accent' : 'bg-inset text-ink hover:bg-line',
      )}
    >
      {selected && (
        <>
          <Icon name="check" />
          <span className="sr-only">{selectedHint}</span>
        </>
      )}
      {children}
    </Link>
  );
}
