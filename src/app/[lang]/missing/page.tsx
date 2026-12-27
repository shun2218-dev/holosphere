import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import NotFound from '../not-found';

/**
 * Where `next.config.ts` sends URLs that match no route, so they get the designed
 * `not-found.tsx`. URLs without a locale use the default one. It reads no request
 * data, so the 404 status is prerendered with the page.
 *
 * `notFound()` is called from the metadata, and the page renders the not-found view
 * itself. Called from the page, it also gives a 404, but Next (16.5.3) then prerenders
 * an empty document that only JavaScript fills in. The pages with an id do the same.
 */
export function generateMetadata(): Metadata {
  notFound();
}

export default function MissingPage() {
  return <NotFound />;
}
