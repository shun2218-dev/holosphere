'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

function Reader({ onChange }: PageQueryProps) {
  const query = useSearchParams().toString();
  useEffect(() => onChange(query), [query, onChange]);
  return null;
}

export interface PageQueryProps {
  /** Called with the address's query, without the "?", on every change. */
  onChange: (query: string) => void;
}

/**
 * Tells its parent the page's query, and renders nothing. `useSearchParams` leaves
 * everything up to the nearest Suspense boundary out of a prerendered page, so only this
 * is in one: the links around it stay in the server's HTML, without the query until the
 * scripts run, and are never replaced (a replaced link would lose the keyboard's focus).
 */
export function PageQuery(props: PageQueryProps) {
  return (
    <Suspense fallback={null}>
      <Reader {...props} />
    </Suspense>
  );
}
