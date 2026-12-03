'use client';

import { useEffect, useRef } from 'react';

/** Anything still streaming in: a `<Suspense>` fallback marks itself busy. */
export const PENDING_SELECTOR = '[aria-busy="true"]';

/** Give up waiting for the page to settle after this long, and scroll anyway. */
const MAX_WAIT_MS = 8000;

/**
 * The section a URL's hash names, when it is one of `ids`; null otherwise. Only known
 * ids, so a stray `#…` from somewhere else does nothing.
 */
export function hashTarget(hash: string, ids: readonly string[]): string | null {
  if (!hash.startsWith('#') || hash.length < 2) return null;
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
  return ids.includes(id) ? id : null;
}

/**
 * Whether the window still sits where the reader landed: at the top, or where the
 * browser's own jump to the section put it (its top at the page's scroll padding).
 * Anywhere else, they scrolled before this could start, and it leaves them there.
 */
export function stillWhereTheyLanded(scrollY: number, targetTop: number | null, padding: number) {
  return scrollY === 0 || (targetTop !== null && Math.abs(targetTop - padding) < 2);
}

export interface ScrollToHashProps {
  /** The ids a hash may name: the table of contents' sections. */
  ids: readonly string[];
}

/**
 * Scrolls once to the section a shared link names (`…#moments`). The browser can't:
 * the page streams in, so the section isn't there yet when it looks, and the parts
 * above it change its place as they arrive. So this waits until nothing on the page
 * is still loading, then scrolls, the way a link in the table of contents would
 * (the page's `scroll-padding-top` keeps it clear of the sticky table of contents).
 *
 * It looks only inside the element it is placed in (the page's `<main>`), both for the
 * section and for what is still loading. Smooth only without `prefers-reduced-motion`.
 * Nothing without a hash, and nothing once the reader has moved on: scrolled, tapped or
 * typed (before this started, too), or gone back or forward to another address.
 */
export function ScrollToHash({ ids }: ScrollToHashProps) {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const id = hashTarget(window.location.hash, ids);
    const root = marker.current?.parentElement;
    if (!id || !root) return;
    // By attribute, not `#id`: some engines answer `#id` from the whole document.
    const find = () => root.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
    const loading = () => root.querySelector(PENDING_SELECTOR) !== null;

    // Scrolled while the page was still loading, before this ran: leave them there.
    const padding =
      Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const top = find()?.getBoundingClientRect().top ?? null;
    if (!stillWhereTheyLanded(window.scrollY, top, padding)) return;

    let finished = false;
    const observer = new MutationObserver(() => {
      if (!loading()) go();
    });
    const timer = window.setTimeout(() => go(), MAX_WAIT_MS);
    const cancelOn = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'hashchange'] as const;

    function stop() {
      finished = true;
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of cancelOn) window.removeEventListener(type, stop);
    }

    function go() {
      if (finished) return;
      stop();
      // Back or forward to another address while this waited: not this section any more.
      if (hashTarget(window.location.hash, ids) !== id) return;
      const target = find();
      if (!target) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }

    for (const type of cancelOn) window.addEventListener(type, stop, { passive: true });
    if (loading()) {
      observer.observe(root, { childList: true, subtree: true, attributes: true });
    } else {
      go();
    }
    return stop;
  }, [ids]);

  // Only there to find the page it sits in.
  return <span ref={marker} hidden />;
}
