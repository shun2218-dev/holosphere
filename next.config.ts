import type { NextConfig } from 'next';

import { LOCALES } from './src/i18n/config';

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Talent detail pages moved `/analytics/[talentId]` → `/talents/[talentId]`
      // (epic #222, issue #223). 308 so search engines and shared links carry
      // over. `/:lang(en|ja)` keeps the bare `/analytics` dashboard untouched;
      // locale-less old links still land here after the proxy's locale redirect.
      {
        source: `/:lang(${LOCALES.join('|')})/analytics/:talentId`,
        destination: '/:lang/talents/:talentId',
        permanent: true,
      },
    ];
  },
  // Enables the `use cache` directive + Partial Prerendering. The dashboard's DB
  // reads are wrapped in `use cache` (see src/db/queries.ts), so the route is
  // prerendered into a static shell and revalidated on the `cacheLife` window.
  cacheComponents: true,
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
