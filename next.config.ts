import type { NextConfig } from 'next';

import { talentAliasRedirects } from './src/data/talent-slug-aliases';
import { DEFAULT_LOCALE, LOCALES } from './src/i18n/config';
import { RESPONSE_HEADERS } from './src/security/response-headers';

const LOCALE_PATTERN = LOCALES.join('|');

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return RESPONSE_HEADERS;
  },
  async redirects() {
    return [
      // Talent detail pages moved `/analytics/[talentId]` → `/talents/[talentId]`
      // (epic #222, issue #223). 308 so search engines and shared links carry
      // over. `/:lang(en|ja)` keeps the bare `/analytics` dashboard untouched;
      // locale-less old links still land here after the proxy's locale redirect.
      {
        source: `/:lang(${LOCALE_PATTERN})/analytics/:talentId`,
        destination: '/:lang/talents/:talentId',
        permanent: true,
      },
      // DEV_IS is part of JP now (#328). `?branch=dev_is` is handled when it's parsed.
      {
        source: `/:lang(${LOCALE_PATTERN})/branches/dev_is`,
        destination: '/:lang/branches/jp',
        permanent: true,
      },
      // Full-name talent addresses (`usada-pekora` → `pekora`, #425 item 7), from a
      // hand-checked map. Here, not in the page: these run before rendering, so the
      // response is a real 308, not a streamed 200 (the v1.18.1 lesson).
      ...talentAliasRedirects(LOCALE_PATTERN),
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [],
      // Runs after real files and static routes (including the API), but before
      // `[lang]` can match. A first segment that is not a locale (`/apix`,
      // `/api/tags`, `/favicon.ico/foo`) goes to the default locale's 404 page. If it reached
      // `[lang]/layout.tsx`, the layout's `notFound()` would be a 500: with
      // Cache Components, Next renders `[lang]/not-found.tsx` inside that same
      // layout, which throws again (#316).
      // Don't send these to `/_not-found`: Vercel serves that static page with a 200.
      // `missing` keeps its 404 status there too.
      // `[/.]` also leaves build outputs such as `ja.rsc` alone.
      // A dynamic route outside `[lang]` (such as `/api/songs/[id]`) would get the
      // 404 too. There are none yet: to add one, exclude it in the lookahead.
      afterFiles: [
        {
          source: `/:path((?!(?:${LOCALE_PATTERN})(?:[/.]|$)|_next/).+)`,
          destination: `/${DEFAULT_LOCALE}/missing`,
        },
      ],
      // Runs when nothing else matched. `[lang]/not-found.tsx` only covers
      // `notFound()` from a matched page, so send these to a page that calls it.
      // A `[...rest]` page would also catch `/_next/*` and break its 404s.
      fallback: [{ source: `/:lang(${LOCALE_PATTERN})/:path+`, destination: '/:lang/missing' }],
    };
  },
  // Enables the `use cache` directive + Partial Prerendering. The dashboard's DB
  // reads are wrapped in `use cache` (see src/db/queries.ts), so the route is
  // prerendered into a static shell and revalidated on the `cacheLife` window.
  cacheComponents: true,
  // Links prefetch as before. Partial Prefetching changes what each link loads ahead,
  // so adopt it as its own change. Unset, every build logs a warning.
  partialPrefetching: false,
  // AGENTS.md is written by hand: stop `next dev` from adding its own blocks to it.
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: {
    // Music-page thumbnails (epic #153) are derived from the video id as
    // `https://i.ytimg.com/vi/{id}/hqdefault.jpg` — zero YouTube API quota.
    // `hqdefault` is the largest variant guaranteed to exist for every video
    // (`maxresdefault` is not); deleted/private videos return a grey placeholder
    // the UI swaps out via an onError fallback.
    remotePatterns: [{ protocol: 'https', hostname: 'i.ytimg.com' }],
  },
};

export default nextConfig;
