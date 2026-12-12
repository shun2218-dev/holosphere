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

/** The page a URL shows: the path and the query, without the `#hash`. */
export const routeKey = (url: { pathname: string; search: string }) =>
  `${url.pathname}${url.search}`;

/**
 * Whether a navigation to `target` would show another page than `current`. A link to
 * a `#section` of the page shown, or to the page itself, never commits a new route,
 * so it must not start the bar.
 */
export function isAnotherPage(target: string, current: string): boolean {
  const base = new URL(current);
  const next = new URL(target, base);
  return next.origin === base.origin ? routeKey(next) !== routeKey(base) : true;
}

/** The one the site uses: Next's instrumentation hook starts it, the layout finishes it. */
export const navProgress = createNavProgress();

/**
 * The address of the page last committed. Next writes the new address to the history
 * as the route commits, so it is read then, not when a navigation starts (a
 * back/forward navigation has already changed the address by that time).
 */
let committedUrl: string | null = null;

/** The layout calls this after each route commits. */
export function routeCommitted(url: string) {
  committedUrl = url;
  navProgress.finish();
}

/**
 * Called by Next when a client-side navigation starts: a `<Link>`, `router.push`, or
 * back/forward (`src/instrumentation-client.ts`). A navigation to the page shown ends
 * any bar: it has replaced the one that was going.
 */
export function onRouterTransitionStart(url: string) {
  if (typeof window === 'undefined') return;
  const current = committedUrl ?? window.location.href;
  if (isAnotherPage(url, current)) navProgress.start();
  else navProgress.finish();
}
