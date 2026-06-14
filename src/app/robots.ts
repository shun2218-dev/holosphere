import type { MetadataRoute } from 'next';

import { getSiteUrl } from '@/site';

/**
 * `robots.txt` — allow crawling of the public site and point crawlers at the
 * sitemap. The API routes and the Basic-Auth-gated Storybook are non-content, so
 * they're disallowed to keep them out of the index.
 */
export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/storybook'],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
