'use client';

import { useEffect } from 'react';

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
 * Smooth only without `prefers-reduced-motion`. Nothing without a hash, and nothing
 * if the reader scrolls, taps or types first: they have already moved on. Renders
 * nothing.
 */
export function ScrollToHash({ ids }: ScrollToHashProps) {
  useEffect(() => {
    const id = hashTarget(window.location.hash, ids);
    if (!id) return;

    let finished = false;
    const observer = new MutationObserver(() => {
      if (!document.querySelector(PENDING_SELECTOR)) go();
    });
    const timer = window.setTimeout(() => go(), MAX_WAIT_MS);
    const userEvents = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

    function stop() {
      finished = true;
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of userEvents) window.removeEventListener(type, stop);
    }

    function go() {
      if (finished) return;
      stop();
      const target = document.getElementById(id as string);
      if (!target) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }

    for (const type of userEvents) window.addEventListener(type, stop, { passive: true });
    if (document.querySelector(PENDING_SELECTOR)) {
      observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    } else {
      go();
    }
    return stop;
  }, [ids]);

  return null;
}
