'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { Icon } from '@/components/ui/Icon';

export interface ClearChoiceLinkProps {
  href: string;
  /** Says who is taken out: 「角巻わための絞り込みを外す」. Also the tooltip. */
  label: string;
  /** The id of what takes focus once the choice, and this link with it, is gone. */
  focusId: string;
  'data-testid'?: string;
}

/**
 * The × beside the one person chosen (#525). It stays a link, because the choice is in
 * the address. Pressing it removes it, so focus moves on to `focusId`; when Back or
 * another link removes it, or the reader has moved on by then, focus is left alone.
 */
export function ClearChoiceLink({
  href,
  label,
  focusId,
  'data-testid': testId,
}: ClearChoiceLinkProps) {
  const pressed = useRef(false);
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const self = link.current;
    // Back, pressed while the page was still loading, takes the press back.
    const forget = () => {
      pressed.current = false;
    };
    window.addEventListener('popstate', forget);
    return () => {
      window.removeEventListener('popstate', forget);
      if (!pressed.current) return;
      pressed.current = false;
      // Still there: the reader went to another page, and Next only hid this one.
      if (self?.isConnected) return;
      // Runs once the new page is in place. Removing a focused link leaves focus on the
      // body, so anything else has been focused since the press (Safari doesn't focus a
      // link on a click, so `onBlur` alone would miss it).
      if (document.activeElement && document.activeElement !== document.body) return;
      // A page Next keeps hidden can have the same id, and a hidden element can't take
      // focus: go on until one does.
      for (const target of document.querySelectorAll<HTMLElement>(`[id="${focusId}"]`)) {
        target.focus({ preventScroll: true });
        if (document.activeElement === target) return;
      }
    };
  }, [focusId]);

  return (
    <Link
      ref={link}
      href={href}
      scroll={false}
      // Not `onClick`, which a click for a new tab also calls.
      onNavigate={() => {
        pressed.current = true;
      }}
      onBlur={(event) => {
        // Not when the whole window loses focus: the link is still the active element then.
        if (document.activeElement !== event.currentTarget) pressed.current = false;
      }}
      aria-label={label}
      title={label}
      data-testid={testId}
      className="grid size-11 shrink-0 place-items-center text-ink hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
    >
      {/* The ring sits at the drawing's corner, not the 44px box's. */}
      <span className="relative grid">
        <Icon name="close" size="lg" />
        <LinkPendingRing placement="corner" />
      </span>
    </Link>
  );
}
