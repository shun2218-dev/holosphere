import type { ReactNode } from 'react';

import { InfoTooltip } from '@/components/InfoTooltip/InfoTooltip';
import { cn } from '@/utils/cn';

import { Card, type CardPadding } from './Card';

export interface DashboardCardTooltip {
  /** Accessible name for the ⓘ trigger. */
  label: string;
  /** The explanatory content shown in the popover. */
  children: ReactNode;
}

export interface DashboardCardProps {
  /** The card's `<h2>` heading. */
  heading: ReactNode;
  /** Optional sub-heading line under the title. */
  sub?: ReactNode;
  /** Optional ⓘ tooltip rendered beside the heading. */
  tooltip?: DashboardCardTooltip;
  /** Card padding scale (defaults to the spacious dashboard size). */
  padding?: CardPadding;
  className?: string;
  children?: ReactNode;
  /**
   * Forwarded to the `<article>`. Without it a `data-testid` passed by a page
   * was silently dropped — the attribute looked applied in the source and did
   * not exist in the DOM, which is worse than not offering it at all.
   */
  'data-testid'?: string;
}

/**
 * The dashboard "panel" pattern: an `<article>` surface with a heading, an
 * optional ⓘ {@link InfoTooltip}, an optional sub-line, then content. Collapses
 * the heading/tooltip/sub block that was hand-rolled ~17× across the analytics
 * and talent pages into one place.
 */
export function DashboardCard({
  heading,
  sub,
  tooltip,
  padding = 'lg',
  className,
  children,
  'data-testid': testId,
}: DashboardCardProps) {
  return (
    <Card as="article" padding={padding} className={className} data-testid={testId}>
      <div className={cn('flex items-center gap-2', sub != null ? 'mb-1' : 'mb-4')}>
        <h2 className="text-xl font-semibold">{heading}</h2>
        {tooltip != null ? (
          <InfoTooltip label={tooltip.label}>{tooltip.children}</InfoTooltip>
        ) : null}
      </div>
      {sub != null ? <p className="mb-6 text-sm text-white/50">{sub}</p> : null}
      {children}
    </Card>
  );
}
