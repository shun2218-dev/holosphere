'use client';

/**
 * SPIKE (#132, throwaway) — loads {@link RechartsRace} exactly the way production loads
 * its only sanctioned chart surface: `next/dynamic(ssr: false)` (see
 * `src/components/GrowthTrendChart/GrowthChartLoader.tsx`). This keeps Recharts in a
 * **separate async chunk** so the build report attributes its bytes to a lazy chunk, not
 * the route's First Load JS — letting us measure the exact weight the bundle guardrail is
 * fighting. (We omit the desktop `matchMedia` gate here on purpose: the spike *wants* to
 * load Recharts to measure it.)
 */

import dynamic from 'next/dynamic';

const RechartsRace = dynamic(() => import('./RechartsRace').then((m) => m.RechartsRace), {
  ssr: false,
  loading: () => (
    <p style={{ fontFamily: 'monospace', color: '#94a3b8' }}>loading Recharts chunk…</p>
  ),
});

export function RechartsRaceLoader() {
  return <RechartsRace />;
}
