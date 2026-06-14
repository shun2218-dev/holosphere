/**
 * Absolute site origin, for resolving metadata URLs that crawlers must fetch
 * absolutely — chiefly the milestone OG image (`/api/og/milestone`) referenced from
 * the talent page's `openGraph` / `twitter` tags. Used to set Next's `metadataBase`,
 * against which the relative image paths resolve.
 *
 * Resolution order:
 *   1. `NEXT_PUBLIC_SITE_URL` — an explicit override (e.g. the custom production domain).
 *   2. `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL` — injected by Vercel per deploy.
 *   3. `http://localhost:3000` — the local-dev fallback.
 *
 * Kept dependency-free and free of `server-only` so it can be imported from server
 * components, route handlers, and tests alike.
 */
/** The brand name — used in the title template, OG `siteName`, and JSON-LD. */
export const SITE_NAME = 'HoloSphere';

/** `title` template appended to each page's segment title (e.g. `Analytics — HoloSphere`). */
export const TITLE_TEMPLATE = `%s — ${SITE_NAME}`;

export function getSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, '');

  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercel) return `https://${vercel.replace(/\/+$/, '')}`;

  return 'http://localhost:3000';
}
