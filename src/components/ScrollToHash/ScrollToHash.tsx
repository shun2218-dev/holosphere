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

/** Where the window is, and where the section sits in it. */
export interface Placement {
  scrollY: number;
  /** The section's top, from the top of the window; null when it isn't there. */
  targetTop: number | null;
  /** The page's `scroll-padding-top`, in px. */
  padding: number;
  viewportHeight: number;
  /** Scrolled as far down as the page goes. */
  atBottom: boolean;
}

/**
 * Whether the window is where a jump to the section leaves it: its top at the page's
 * scroll padding or, on a page too short to bring it that high, scrolled to the end
 * with the section in view below that line.
 */
export function atTheSection({ targetTop, padding, viewportHeight, atBottom }: Placement) {
  if (targetTop === null) return false;
  if (Math.abs(targetTop - padding) < 2) return true;
  return atBottom && targetTop > padding && targetTop < viewportHeight;
}

/**
 * Whether the window still sits where the reader landed: at the top, or where the
 * browser's own jump to the section put it. Anywhere else, they scrolled before this
 * could start, and it leaves them there.
 */
export function stillWhereTheyLanded(placement: Placement) {
  return placement.scrollY === 0 || atTheSection(placement);
}

/**
 * A reload, or back or forward: the browser puts the window back where the reader
 * left it, which this must not undo.
 */
export function restoresScroll(navigationType: string | undefined) {
  return navigationType === 'reload' || navigationType === 'back_forward';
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
 * Nothing without a hash, after a reload or back/forward (the browser restores the
 * reader's place), and nothing once the reader has moved on: scrolled, tapped or typed
 * (before this started, too), the window moved some other way while it waited, or the
 * address changed to another hash.
 */
export function ScrollToHash({ ids }: ScrollToHashProps) {
  const marker = useRef<HTMLSpanElement>(null);
  // The effect runs again only when the ids themselves change, not a new array of them.
  const idList = ids.join('\n');

  useEffect(() => {
    const known = idList.split('\n');
    const id = hashTarget(window.location.hash, known);
    const root = marker.current?.parentElement;
    if (!id || !root) return;
    const navigation = performance.getEntriesByType?.('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (restoresScroll(navigation?.type)) return;

    // By attribute, not `#id`: some engines answer `#id` from the whole document.
    const find = () => root.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
    const loading = () => root.querySelector(PENDING_SELECTOR) !== null;
    const padding =
      Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const placement = (): Placement => {
      const scroller = document.scrollingElement ?? document.documentElement;
      return {
        scrollY: window.scrollY,
        targetTop: find()?.getBoundingClientRect().top ?? null,
        padding,
        viewportHeight: window.innerHeight,
        atBottom: window.scrollY + window.innerHeight >= scroller.scrollHeight - 2,
      };
    };

    // Scrolled while the page was still loading, before this ran: leave them there.
    if (!stillWhereTheyLanded(placement())) return;
    const startY = window.scrollY;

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
      if (hashTarget(window.location.hash, known) !== id) return;
      const target = find();
      if (!target) return;
      // The window moved while this waited, with no input to say so (the browser
      // putting back an earlier place, say), and not to the section: leave it.
      if (window.scrollY !== startY && !atTheSection(placement())) return;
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
  }, [idList]);

  // Only there to find the page it sits in.
  return <span ref={marker} hidden />;
}
