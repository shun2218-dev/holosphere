import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

import { Card } from './Card';

export interface DashboardCardProps {
  /** The card's `<h2>` heading. */
  heading: ReactNode;
  /** Optional sub-heading line under the title. */
  sub?: ReactNode;
  className?: string;
  children?: ReactNode;
  /**
   * Forwarded to the `<article>`. Without it a `data-testid` passed by a page
   * was silently dropped — the attribute looked applied in the source and did
   * not exist in the DOM, which is worse than not offering it at all.
   */
  'data-testid'?: string;
}

/** A card with a heading and an optional line under it, then its content: the lists on `/branches`. */
export function DashboardCard({
  heading,
  sub,
  className,
  children,
  'data-testid': testId,
}: DashboardCardProps) {
  return (
    <Card as="article" className={className} data-testid={testId}>
      <h2 className={cn('font-semibold text-xl', sub != null ? 'mb-1' : 'mb-4')}>{heading}</h2>
      {sub != null ? <p className="mb-6 text-sm text-muted">{sub}</p> : null}
      {children}
    </Card>
  );
}
