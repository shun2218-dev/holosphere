import { notFound } from 'next/navigation';

/**
 * Where `next.config.ts` sends `/{lang}/…` URLs that match no route, so they get
 * the designed `not-found.tsx`. It reads no request data, so the 404 status is
 * prerendered with the page.
 */
export default function MissingPage() {
  notFound();
}
