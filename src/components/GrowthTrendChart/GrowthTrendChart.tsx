import { Icon } from '@/components/ui/Icon';
import type { GrowthSeries } from '@/domain/talent/growth';
import type { Locale } from '@/i18n/config';

import { GrowthChartLoader } from './GrowthChartLoader';
import { DEFAULT_GROWTH_LABELS, type GrowthChartLabels } from './labels';

/**
 * Growth & trend charts (UI_SPEC §3.6) — the Persona B, desktop counterpart to the
 * glanceable sparkline. A **Server Component** that owns the one decision worth
 * keeping off the client: *is there data?* When the per-talent `video_stats_history`
 * read is empty (the current reality, until the metrics sweep runs), it renders a
 * pure-HTML **empty state** and pulls in **no** chart JS at all. Only when there is a
 * drawable series does it hand off to the {@link GrowthChartLoader} client island,
 * which desktop-gates and `next/dynamic`-imports Recharts (R2 / bundle guardrail).
 *
 * No-shaming (principle 1): the series is the talent's own history — never a
 * cross-talent ranking. The empty state is encouraging ("more to come"), never a
 * zero or a deficit (R6).
 */
export interface GrowthTrendChartProps {
  /** Pre-aggregated series from `getTalentGrowth`, built on the server. */
  series: GrowthSeries;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: GrowthChartLabels;
  /** Active locale — drives `Intl` number/date formatting in the canvas. */
  locale?: Locale;
  className?: string;
}

export function GrowthTrendChart({
  series,
  labels = DEFAULT_GROWTH_LABELS,
  locale = 'en',
  className,
}: GrowthTrendChartProps) {
  if (!series.hasData) {
    return (
      <figure className={className} data-testid="growth-trend">
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center"
          data-testid="growth-trend-empty"
        >
          <Icon name="trending-up" size="xl" className="opacity-70" />
          <p className="text-sm font-semibold text-white/80">{labels.emptyTitle}</p>
          <p className="max-w-md text-sm text-white/50">{labels.empty}</p>
        </div>
      </figure>
    );
  }

  return (
    <figure className={className} data-testid="growth-trend">
      <GrowthChartLoader series={series} labels={labels} locale={locale} />
    </figure>
  );
}
