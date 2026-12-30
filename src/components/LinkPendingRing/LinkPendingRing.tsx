'use client';

import { useLinkStatus } from 'next/link';

export interface LinkPendingRingProps {
  /**
   * Where it sits in its link, which must be `relative`. `end`: just after the label,
   * for tabs and chips. `corner`: on an icon's top right corner, on the page's colour.
   * `icon`: in place of the icon beside it, which fades out (#612).
   * `avatar`: over a round アバター, a dark veil with the ring in the middle (#524). The
   * element around everything about that person must have `data-nav-person`: it stays
   * bright while the page dims, and a press on any of its links marks the アバター.
   * `square`: the same over a square アバター (#651).
   * `none`: draws nothing, for such a link that isn't on the アバター, like the name.
   */
  placement?: 'end' | 'corner' | 'icon' | 'avatar' | 'square' | 'none';
}

const CLASSES = {
  end: 'link-pending-ring',
  corner: 'link-pending-ring link-pending-ring-corner',
  icon: 'link-pending-ring link-pending-ring-icon',
  avatar: 'link-pending-avatar',
  square: 'link-pending-avatar link-pending-avatar-square',
  none: 'hidden',
} as const;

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
      className={CLASSES[placement]}
      data-pending={pending ? '' : undefined}
      data-link-pending-ring=""
    />
  );
}
