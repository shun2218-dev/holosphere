'use client';

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

import { cameBack, forgetOldTraversal } from './came-back';

/** Anything still streaming in: a `<Suspense>` fallback marks itself busy. */
export const PENDING_SELECTOR = '[aria-busy="true"]';

/**
 * On the history entry a jump inside the page makes (`jumpToSection`). Coming back to it
 * from another page, the browser returns the reader to where they left, so this mustn't
 * take its hash for a shared link's (#548).
 */
export const SECTION_JUMP_KEY = 'sectionJump';

const noChanges = () => () => {};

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
    // Next writes `#recent#recent` when a link to another page is followed again.
    id = decodeURIComponent(hash.split('#')[1]);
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

/** Where the window is now, for this section. */
export function placementOf(section: Element | null): Placement {
  const root = document.documentElement;
  const scroller = document.scrollingElement ?? root;
  return {
    scrollY: window.scrollY,
    targetTop: section?.getBoundingClientRect().top ?? null,
    padding: Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0,
    viewportHeight: window.innerHeight,
    atBottom: window.scrollY + window.innerHeight >= scroller.scrollHeight - 2,
  };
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
 * section and for what is still loading. Smooth only on a page opened by its address, and
 * without `prefers-reduced-motion`.
 * Nothing without a hash, after a reload or back/forward (the browser restores the
 * reader's place), for a hash that a jump inside the page made, and nothing once the
 * reader has moved on: scrolled, tapped or typed (before this started, too), the window
 * moved some other way while it waited, or the address changed to another hash.
 *
 * It also takes the sections' ids away while Next keeps the page hidden (#548). On the
 * way back, the page shows again before the browser puts the window back, and with a
 * hash in the address and its section there, browsers go to the section instead of to
 * where the reader was. Next looks for a link's section before the ids are back, so after
 * a link this goes there itself, at once.
 *
 * On a page that a link opens for the first time, the section isn't there when Next looks,
 * so the window stays where the page before it was scrolled to (#584). That isn't the
 * reader's place on this page: this starts from the top, as on a page opened by its address.
 */
export function ScrollToHash({ ids }: ScrollToHashProps) {
  const marker = useRef<HTMLSpanElement>(null);
  // The effect runs again only when the ids themselves change, not a new array of them.
  const idList = ids.join('\n');
  const removedIds = useRef(new Map<Element, string>());
  const wasHidden = useRef(false);
  /** The hash has been dealt with: new ids must not move a page someone is reading. */
  const done = useRef(false);
  // True while React takes over the server's HTML, so not on a page that a link opened.
  const hydrating = useSyncExternalStore(
    noChanges,
    () => false,
    () => true,
  );
  const [openedByAddress] = useState(hydrating);

  // Only when the page is hidden, not when the ids change.
  useLayoutEffect(
    () => () => {
      wasHidden.current = true;
      forgetOldTraversal();
    },
    [],
  );

  // A layout effect: undone in the same step that hides the page.
  useLayoutEffect(() => {
    const root = marker.current?.parentElement;
    const removed = removedIds.current;
    const takeIdsAway = () => {
      for (const id of idList.split('\n')) {
        const section = root?.querySelector(`[id="${CSS.escape(id)}"]`);
        if (!section) continue;
        removed.set(section, id);
        section.removeAttribute('id');
      }
    };
    // Next had dropped this page and built it again for back or forward. The browser puts
    // the window back after this, and would go to the section instead, as above (#596).
    if (cameBack()) takeIdsAway();
    // After the browser has put the window back, and after `popstate`.
    const timer = window.setTimeout(() => {
      for (const [section, id] of removed) section.id = id;
      removed.clear();
      if (!wasHidden.current) return;
      wasHidden.current = false;
      const byLink = !cameBack();
      // What was still loading when it was hidden can move the section after this.
      done.current = !(byLink && root?.querySelector(PENDING_SELECTOR));
      const id = byLink && hashTarget(window.location.hash, idList.split('\n'));
      if (id) root?.querySelector(`[id="${CSS.escape(id)}"]`)?.scrollIntoView();
    });
    return () => {
      window.clearTimeout(timer);
      takeIdsAway();
    };
  }, [idList]);

  useEffect(() => {
    const known = idList.split('\n');
    const id = hashTarget(window.location.hash, known);
    const root = marker.current?.parentElement;
    if (!id || !root || done.current) return;
    if (window.history.state?.[SECTION_JUMP_KEY]) return;
    const navigation = performance.getEntriesByType?.('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    // How the document was loaded: that says nothing about a page a link opens after it.
    if (openedByAddress && restoresScroll(navigation?.type)) return;

    // By attribute, not `#id`: some engines answer `#id` from the whole document.
    const find = () => root.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
    const loading = () => root.querySelector(PENDING_SELECTOR) !== null;
    const placement = () => placementOf(find());

    let startY = 0;
    let finished = false;
    const observer = new MutationObserver(() => {
      if (!loading()) go();
    });
    let timer: number | undefined;
    const cancelOn = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'hashchange'] as const;

    function stop() {
      finished = true;
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of cancelOn) window.removeEventListener(type, finish);
    }

    /** The reader has taken over, or it has gone there: not again. */
    function finish() {
      done.current = true;
      stop();
    }

    function go() {
      if (finished) return;
      finish();
      // Back or forward to another address while this waited: not this section any more.
      if (hashTarget(window.location.hash, known) !== id) return;
      const target = find();
      if (!target) return;
      // The window moved while this waited, with no input to say so (the browser
      // putting back an earlier place, say), and not to the section: leave it.
      if (window.scrollY !== startY && !atTheSection(placement())) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Going to another page is at once (UI_SPEC §1.0): only a shared link's is smooth.
      const smooth = openedByAddress && !reduce;
      target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    }

    function start() {
      // Scrolled while the page was still loading, before this ran: leave them there.
      if (!stillWhereTheyLanded(placement())) return finish();
      startY = window.scrollY;
      timer = window.setTimeout(go, MAX_WAIT_MS);
      for (const type of cancelOn) window.addEventListener(type, finish, { passive: true });
      if (loading()) {
        observer.observe(root as Element, { childList: true, subtree: true, attributes: true });
      } else {
        go();
      }
    }

    if (openedByAddress) {
      start();
    } else {
      // A moment later, when `cameBack` can tell, and the ids of a kept page are back.
      timer = window.setTimeout(() => {
        // By back or forward, the browser puts the window back, also when that is the
        // top, where this would take the reader for someone who has just arrived (#596).
        if (done.current || cameBack()) return;
        if (!atTheSection(placement())) window.scrollTo(0, 0);
        start();
      });
    }
    return stop;
  }, [idList, openedByAddress]);

  // Only there to find the page it sits in.
  return <span ref={marker} hidden />;
}
