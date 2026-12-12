'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';

import { type NavPhase, navProgress, routeCommitted } from './nav-progress';

export interface NavProgressBarProps {
  phase: NavPhase;
}

/**
 * The bar itself (#490): 3px of the site's accent with a soft glow along the top of
 * the window, below the notch on a phone. It runs while `shown` and fades out while
 * `finishing`. With reduced motion it is a still line. The styles are in
 * `globals.css` (`.nav-progress`).
 */
export function NavProgressBar({ phase }: NavProgressBarProps) {
  return (
    <div aria-hidden="true" className="nav-progress" data-state={phase} data-testid="nav-progress">
      <span />
    </div>
  );
}

const serverPhase = (): NavPhase => 'idle';

/**
 * The bar, driven by `navProgress`. It is idle in the server's HTML and until a
 * navigation starts, so without JavaScript nothing shows. While it is shown, the
 * page's `<main>` dims (`html[data-nav-pending]`), but not the nav.
 *
 * It reads no request data, so it needs no Suspense boundary and hydrates with the
 * layout's shell, before any link can be clicked.
 */
export function NavProgress() {
  const phase = useSyncExternalStore(navProgress.subscribe, navProgress.getPhase, serverPhase);
  useEffect(() => {
    const root = document.documentElement;
    if (phase === 'shown') root.setAttribute('data-nav-pending', '');
    else root.removeAttribute('data-nav-pending');
  }, [phase]);
  return <NavProgressBar phase={phase} />;
}

/**
 * Tells `navProgress` that a route committed. The path and the query re-render it on
 * every navigation, including `?view=` on the same path. The address is read from
 * the window, as the start of a navigation reads it (`nav-progress.ts`).
 *
 * `useSearchParams` needs a Suspense boundary in a prerendered shell, so the layout
 * puts this in one of its own, apart from the bar.
 */
export function NavCommitSignal() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    // Both only say when to look; the window has the new address by now.
    void pathname;
    void search;
    routeCommitted(window.location.href);
  }, [pathname, search]);
  return null;
}
