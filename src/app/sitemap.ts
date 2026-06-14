import type { MetadataRoute } from 'next';

import { getTalents } from '@/db/queries';
import { buildSitemapEntries } from '@/seo/sitemap-urls';
import { getSiteUrl } from '@/site';

/**
 * Dynamic sitemap (`/sitemap.xml`). Enumerates the home + analytics pages and
 * one entry per talent detail page, for every locale with hreflang alternates
 * (see {@link buildSitemapEntries}).
 *
 * The roster comes from the same hourly-cached `getTalents()` read the pages use
 * — no extra DB load and no fetching on the request path. This route is itself
 * cached by Next (it touches no request-time API), refreshing on the cache
 * window like the rest of the dashboard.
 *
 * `lastModified` is deliberately omitted: a per-request `new Date()` would make
 * the route dynamic and stamp every URL with "just now" on each crawl, which is
 * a misleading freshness signal. Without an accurate per-page modified time, no
 * `<lastmod>` is the honest choice.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const talents = await getTalents();
  return buildSitemapEntries({
    siteUrl: getSiteUrl(),
    talentIds: talents.map((talent) => talent.id),
  });
}
