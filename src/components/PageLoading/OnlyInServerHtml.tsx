'use client';

import { type ReactNode, use } from 'react';

/** Made once, outside render: `use` needs the same promise on every try. */
const never = new Promise<never>(() => {});

/**
 * A `<Suspense>` fallback that shows only as the server's HTML, on a first visit (#618).
 *
 * In the browser it suspends too. "If `fallback` suspends while rendering, it will
 * activate the closest parent Suspense boundary" (React's `<Suspense>` reference), and
 * there is none between a page and the root. Next's router navigates in a Transition,
 * which never hides what is already on the screen, so React keeps the page being left
 * until the new one's data has arrived. The promise never settles, but the data does,
 * and that is what makes React try again.
 *
 * On a first visit React leaves the server's fallback alone until its content comes: it
 * never hydrates a fallback, so the two sides can't mismatch.
 */
export function OnlyInServerHtml({ children }: { children: ReactNode }) {
  if (typeof window !== 'undefined') use(never);
  return children;
}
