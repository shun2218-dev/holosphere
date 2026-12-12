'use client';

import { useLinkStatus } from 'next/link';

import { cn } from '@/utils/cn';

export interface LinkPendingRingProps {
  /**
   * Where it sits in its link, which must be `relative`. `end`: just after the label,
   * for tabs and chips. `corner`: on an avatar's top right corner, on the page's colour.
   */
  placement?: 'end' | 'corner';
}

/**
 * A small spinning ring on the link someone pressed, while its page loads (#490).
 * Put it inside a `<Link>`: `useLinkStatus` reads that link's state.
 *
 * It is always there and placed outside the flow, so it never moves the label, and
 * shows only after 0.1s, like the bar at the top. A link that holds a pending ring
 * can colour itself with `has-data-pending:` (the tabs turn the accent). The styles
 * are in `globals.css` (`.link-pending-ring`). Without JavaScript it never shows.
 */
export function LinkPendingRing({ placement = 'end' }: LinkPendingRingProps) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden="true"
      className={cn('link-pending-ring', placement === 'corner' && 'link-pending-ring-corner')}
      data-pending={pending ? '' : undefined}
      data-link-pending-ring=""
    />
  );
}
