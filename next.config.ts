import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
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
