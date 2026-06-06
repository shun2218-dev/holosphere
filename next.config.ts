import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Enables the `use cache` directive + Partial Prerendering. The dashboard's DB
  // reads are wrapped in `use cache` (see src/db/queries.ts), so the route is
  // prerendered into a static shell and revalidated on the `cacheLife` window.
  cacheComponents: true,
};

export default nextConfig;
