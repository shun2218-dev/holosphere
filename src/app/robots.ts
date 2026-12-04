import type { MetadataRoute } from 'next';

import { getSiteUrl } from '@/site';

/**
 * AI crawlers that fetch a page to answer or cite it in a search (#441). They may
 * read the site like everyone else.
 */
export const AI_SEARCH_BOTS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'PerplexityBot',
  'Perplexity-User',
  'Claude-SearchBot',
  'Claude-User',
] as const;

/**
 * Crawlers, and robots.txt tokens, that collect pages to train models (#441). The
 * owner chose to turn them away. `Google-Extended` and `Applebot-Extended` are only
 * tokens: Google Search, AI Overviews and Apple's search still read the site.
 */
export const AI_TRAINING_BOTS = [
  'GPTBot',
  'ClaudeBot',
  'Google-Extended',
  'CCBot',
  'Applebot-Extended',
  'meta-externalagent',
  'Bytespider',
] as const;

/**
 * `robots.txt` — allow crawling of the public site and point crawlers at the
 * sitemap. The API routes and the Basic-Auth-gated Storybook are non-content, so
 * they're disallowed to keep them out of the index, except the share-card images.
 * AI search crawlers are allowed; AI training crawlers are not (#441).
 */
export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  // A crawler follows only the group that names it, so the search bots' group
  // repeats the rules for everyone.
  const site = {
    // The share cards (`/api/og/*`) are images that pages point to, so crawlers
    // that unfurl a link must be able to read them. The longer rule wins.
    allow: ['/', '/api/og/'],
    disallow: ['/api/', '/storybook'],
  };
  return {
    rules: [
      { userAgent: '*', ...site },
      { userAgent: [...AI_SEARCH_BOTS], ...site },
      { userAgent: [...AI_TRAINING_BOTS], disallow: '/' },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
