/**
 * When the bar at the top of the window shows during a client-side navigation (#490).
 *
 * `idle` → `waiting` when a navigation starts. Only if it is still going after
 * `showAfterMs` does it become `shown`, so a fast one never flickers. When the new
 * route commits, a shown bar is `finishing` (fading out) for `fadeMs`, then `idle`;
 * one still `waiting` goes straight back to `idle`. A navigation that never commits
 * (Next gave up, or went to the page already shown) is let go after `giveUpMs`.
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

export interface NavProgress {
  /** A navigation started, or another one started before the last one committed. */
  start: () => void;
  /** The new route committed. */
  finish: () => void;
  getPhase: () => NavPhase;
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
  const listeners = new Set<() => void>();

  const set = (next: NavPhase) => {
    if (next === phase) return;
    phase = next;
    for (const listener of listeners) listener();
  };
  const stop = (timer: unknown) => {
    if (timer !== null) timers.clear(timer);
    return null;
  };

  const finish = () => {
    showTimer = stop(showTimer);
    giveUpTimer = stop(giveUpTimer);
    if (phase === 'waiting') set('idle');
    if (phase !== 'shown') return;
    set('finishing');
    fadeTimer = timers.set(() => {
      fadeTimer = null;
      set('idle');
    }, fadeMs);
  };

  const start = () => {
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

  return {
    start,
    finish,
    getPhase: () => phase,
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

/** The one the site uses: Next's instrumentation hook starts it, the layout finishes it. */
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
  navProgress.finish();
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
