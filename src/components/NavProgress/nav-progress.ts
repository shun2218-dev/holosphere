import { LOADING_PLACEHOLDER_ATTR } from '@/components/ui/loading-placeholder';

/**
 * When the bar at the top of the window shows during a client-side navigation (#490).
 *
 * `idle` → `waiting` when a navigation starts. Only if it is still going after
 * `showAfterMs` does it become `shown`, so a fast one never flickers. When it ends,
 * a shown bar is `finishing` (fading out) for `fadeMs`, then `idle`; one still
 * `waiting` goes straight back to `idle`. A navigation that never ends (Next gave
 * up, or went to the page already shown) is let go after `giveUpMs`.
 *
 * It ends once the new route has committed and its data has arrived (#497). The pages
 * wait for their data before they commit (`PageSuspense`, #618), so both are usually the
 * same moment. A boundary that shows its placeholder in the browser commits first and
 * streams the data in after: `commit` says the route committed and how to wait for the
 * rest; the phase does not change then, but `isCommitted` does.
 *
 * Plain timers and no DOM, so the timing can be tested on its own.
 */
export type NavPhase = 'idle' | 'waiting' | 'shown' | 'finishing';

export interface NavTimers {
  set: (run: () => void, ms: number) => unknown;
  clear: (id: unknown) => void;
}

export interface NavProgressOptions {
  showAfterMs?: number;
  fadeMs?: number;
  giveUpMs?: number;
  timers?: NavTimers;
}

/**
 * Waits for a committed page to finish loading: calls `done` once it has (at once
 * if it already has), and returns how to stop waiting.
 */
export type WaitForPage = (done: () => void) => () => void;

export interface NavProgress {
  /** A navigation started, or another one started before the last one ended. */
  start: () => void;
  /**
   * The new route committed. The navigation ends when `waitForPage` says the page
   * has loaded, or at once without it. Nothing happens with no navigation going.
   */
  commit: (waitForPage?: WaitForPage) => void;
  /** The navigation ended (or was replaced by a link to the page shown). */
  finish: () => void;
  getPhase: () => NavPhase;
  /** The route has committed and its page is still loading: only the bar shows. */
  isCommitted: () => boolean;
  subscribe: (listener: () => void) => () => void;
}

/** 0.1s: a navigation faster than this shows nothing (the issue's acceptance criterion). */
export const SHOW_AFTER_MS = 100;
/** As long as the bar's fade out. */
export const FADE_MS = 200;
/** Longer than the slowest page has ever taken (7s, #490), so only a lost one hits it. */
export const GIVE_UP_MS = 20_000;

const BROWSER_TIMERS: NavTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export function createNavProgress({
  showAfterMs = SHOW_AFTER_MS,
  fadeMs = FADE_MS,
  giveUpMs = GIVE_UP_MS,
  timers = BROWSER_TIMERS,
}: NavProgressOptions = {}): NavProgress {
  let phase: NavPhase = 'idle';
  let showTimer: unknown = null;
  let fadeTimer: unknown = null;
  let giveUpTimer: unknown = null;
  let committed = false;
  let stopWaiting: (() => void) | null = null;
  /** Counts the waits, so a late `done` from one that was stopped does nothing. */
  let wait = 0;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const set = (next: NavPhase) => {
    if (next === phase) return;
    phase = next;
    notify();
  };
  /** Back to before the commit; returns whether that changed anything. */
  const uncommit = () => {
    wait += 1;
    const stopping = stopWaiting;
    stopWaiting = null;
    stopping?.();
    if (!committed) return false;
    committed = false;
    return true;
  };
  const stop = (timer: unknown) => {
    if (timer !== null) timers.clear(timer);
    return null;
  };

  const finish = () => {
    showTimer = stop(showTimer);
    giveUpTimer = stop(giveUpTimer);
    const wasCommitted = uncommit();
    const before = phase;
    if (phase === 'waiting') set('idle');
    if (phase !== 'shown') {
      // `set` has told the listeners, unless the phase stayed as it was.
      if (wasCommitted && phase === before) notify();
      return;
    }
    set('finishing');
    fadeTimer = timers.set(() => {
      fadeTimer = null;
      set('idle');
    }, fadeMs);
  };

  const start = () => {
    // A new navigation: the page of the last one no longer counts, and this one's
    // page is not here yet.
    if (uncommit()) notify();
    giveUpTimer = stop(giveUpTimer);
    giveUpTimer = timers.set(finish, giveUpMs);
    if (phase === 'finishing') {
      // Back before it faded: no need to wait again.
      fadeTimer = stop(fadeTimer);
      set('shown');
      return;
    }
    // Already waiting or shown: the first click still counts for the threshold.
    if (phase !== 'idle') return;
    set('waiting');
    showTimer = timers.set(() => {
      showTimer = null;
      set('shown');
    }, showAfterMs);
  };

  const commit = (waitForPage?: WaitForPage) => {
    if (phase !== 'waiting' && phase !== 'shown') return;
    uncommit();
    if (!waitForPage) {
      finish();
      return;
    }
    committed = true;
    notify();
    // The give-up timer keeps running: a placeholder that never goes lets go at 20s.
    const current = wait;
    let ended = false;
    const stopping = waitForPage(() => {
      if (current !== wait) return;
      ended = true;
      finish();
    });
    if (ended) stopping();
    else stopWaiting = stopping;
  };

  return {
    start,
    commit,
    finish,
    getPhase: () => phase,
    isCommitted: () => committed,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * The page a URL shows, written one way: the origin, the path and the query, without
 * the `#hash`. The query is decoded and sorted, so `?q=a%20b` and `?q=a+b`, or `?a=1&b=2`
 * and `?b=2&a=1`, are the same page (#490). Relative URLs resolve against `base`.
 */
export function canonicalRoute(url: string, base?: string): string {
  const parsed = new URL(url, base);
  const query = new URLSearchParams(parsed.search);
  query.sort();
  const search = query.toString();
  return `${parsed.origin}${parsed.pathname}${search ? `?${search}` : ''}`;
}

/**
 * Whether a navigation to `target` would show another page than `current`. A link to
 * a `#section` of the page shown, or to the page itself (however its query is
 * written), never commits a new route, so it must not start the bar.
 */
export function isAnotherPage(target: string, current: string): boolean {
  return canonicalRoute(target, current) !== canonicalRoute(current);
}

/**
 * A placeholder in the page's `<main>` (`loading-placeholder.ts`), or `<main>` itself
 * as one (a fallback can render the whole `<main>`). The nav and the footer have
 * their own boundaries outside it, which say nothing about the page.
 */
const PAGE_PLACEHOLDER = `main[${LOADING_PLACEHOLDER_ATTR}], main [${LOADING_PLACEHOLDER_ATTR}]`;

/** Rendered on the page: not in a hidden subtree (`display: none` on it or an ancestor). */
function isShown(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.hasAttribute('hidden')) return false;
    if (view?.getComputedStyle(node).display === 'none') return false;
  }
  return true;
}

/**
 * Waits until the page's `<main>` has no placeholder left (#497): done at once when
 * it has none, otherwise when the last one goes. React swaps a placeholder for its
 * content, and the content's own placeholders in, in one commit, so the observer
 * never sees the page between them.
 */
export function waitForPlaceholders(done: () => void, root: Document = document): () => void {
  // Only the page shown counts: Next keeps up to 3 earlier pages in the document,
  // hidden by React's <Activity> (`display: none`), and one left while it was still
  // loading keeps its placeholders there.
  const loading = () => [...root.querySelectorAll(PAGE_PLACEHOLDER)].some(isShown);
  if (!loading()) {
    done();
    return () => {};
  }
  const observer = new MutationObserver(() => {
    if (loading()) return;
    observer.disconnect();
    done();
  });
  // `style` and `hidden` too: Activity hides a page by its style, not by removing it.
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'hidden'],
  });
  return () => observer.disconnect();
}

/** The one the site uses: Next's instrumentation hook starts it, the layout ends it. */
export const navProgress = createNavProgress();

/**
 * The page last committed, from `canonicalRoute`. Next writes the new address to the
 * history as the route commits, so it is read then, not when a navigation starts (a
 * back/forward navigation has already changed the address by that time).
 */
let committedRoute: string | null = null;

/**
 * The page the navigation going on started from, or null when none is. A report of
 * that page is not the navigation's commit: the layout's signal can hydrate after a
 * click and before the new page arrives, and then reports the page still shown.
 *
 * The commit is "any other page", not "the target": a redirect (`/orbit` →
 * `/talents?view=collab`) commits another address than the one asked for. Back and
 * forward are the same: Next passes the address the window already shows, which is
 * the target, and the page they leave is the one they started from.
 */
let pendingFrom: string | null = null;

/** The layout calls this after each route commits, and once when it hydrates. */
export function routeCommitted(url: string) {
  const route = canonicalRoute(url);
  committedRoute = route;
  if (pendingFrom === null || route === pendingFrom) return;
  pendingFrom = null;
  // The route has committed; the navigation goes on until its data has arrived.
  navProgress.commit(waitForPlaceholders);
}

/**
 * Called by Next when a client-side navigation starts: a `<Link>`, `router.push`, or
 * back/forward (`src/instrumentation-client.ts`). A navigation to the page shown ends
 * any bar: it has replaced the one that was going.
 */
export function onRouterTransitionStart(url: string) {
  if (typeof window === 'undefined') return;
  const current = committedRoute ?? canonicalRoute(window.location.href);
  if (isAnotherPage(url, current)) {
    pendingFrom = current;
    navProgress.start();
  } else {
    pendingFrom = null;
    navProgress.finish();
  }
}
