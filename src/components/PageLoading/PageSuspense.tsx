import { type ReactNode, Suspense } from 'react';

import { OnlyInServerHtml } from './OnlyInServerHtml';
import { PageLoading, type PageLoadingProps } from './PageLoading';

export interface PageSuspenseProps extends PageLoadingProps {
  children: ReactNode;
}

/**
 * The one boundary for the part of a page that waits for the request (#618), so every
 * page loads the same way:
 *
 * - Navigating inside the site, the page being left stays, dimmed, with the bar at the
 *   top (`NavProgress`), until the new one is ready.
 * - On a first visit there is no page to keep: the site header, then `PageLoading`.
 *
 * Check an id before this boundary, not under it: under it the status is already 200
 * (#284). Don't give it a `key`, and don't nest one in another: a page has one wait.
 *
 * Two things freeze the page until the content arrives, instead of showing a fallback: an
 * urgent (non-Transition) context update above this while it waits, and a client component
 * inside it that suspends outside a Transition. Wrap such an update in `startTransition`.
 */
export function PageSuspense({ as, children }: PageSuspenseProps) {
  return (
    <Suspense
      fallback={
        <OnlyInServerHtml>
          <PageLoading as={as} />
        </OnlyInServerHtml>
      }
    >
      {children}
    </Suspense>
  );
}
