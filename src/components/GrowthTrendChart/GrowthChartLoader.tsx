'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

import type { GrowthSeries } from '@/domain/talent/growth';
import type { Locale } from '@/i18n/config';

import type { GrowthChartLabels } from './labels';

/**
 * Client loader for the Recharts canvas (UI_SPEC §3.6 / §4.1) — the component that
 * enforces the **bundle guardrail** (R2). Two things keep Recharts off Persona A's
 * mobile path:
 *
 *   1. `next/dynamic(() => import('./GrowthChartCanvas'), { ssr: false })` — a literal
 *      top-level dynamic import (the only form Next can code-split / preload), so the
 *      Recharts chunk is fetched **on the client, on demand**, never in the server
 *      payload. `ssr: false` is legal here precisely because this is a Client Component
 *      (it errors in a Server Component — see `next/dist/docs/.../lazy-loading.md`).
 *   2. A **desktop `matchMedia` gate** — the dynamic component is only rendered once
 *      `(min-width: 1024px)` matches, so a phone (or a narrow desktop window) never
 *      even triggers the chunk fetch. The initial render is the skeleton on both
 *      server and client (`isDesktop` starts `false`), so there is no hydration
 *      mismatch; the effect then upgrades to the chart on desktop.
 *
 * Rendered only when the parent {@link GrowthTrendChart} has decided there *is* data —
 * the empty state stays pure server HTML and pulls in none of this.
 */
const DESKTOP_QUERY = '(min-width: 1024px)';

const GrowthChartCanvas = dynamic(
  () => import('./GrowthChartCanvas').then((mod) => mod.GrowthChartCanvas),
  {
    ssr: false,
    loading: () => <ChartSkeleton />,
  },
);

function ChartSkeleton() {
  return (
    <div data-testid="growth-chart-skeleton" aria-hidden="true" className="animate-pulse">
      <div className="mb-4 flex gap-2">
        <div className="h-6 w-32 rounded-full bg-white/10" />
        <div className="h-6 w-40 rounded-full bg-white/5" />
      </div>
      <div className="h-[340px] w-full rounded-xl bg-white/[0.04]" />
    </div>
  );
}

/** SSR-safe desktop check: starts `false`, upgrades after mount, tracks changes. */
function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(DESKTOP_QUERY);
    const update = () => setIsDesktop(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  return isDesktop;
}

export interface GrowthChartLoaderProps {
  series: GrowthSeries;
  labels?: GrowthChartLabels;
  locale?: Locale;
}

export function GrowthChartLoader({ series, labels, locale }: GrowthChartLoaderProps) {
  const isDesktop = useIsDesktop();

  // Until we know we're on desktop, render only the skeleton — which also means the
  // Recharts chunk is never requested on a mobile viewport.
  if (!isDesktop) return <ChartSkeleton />;

  return <GrowthChartCanvas series={series} labels={labels} locale={locale} />;
}
