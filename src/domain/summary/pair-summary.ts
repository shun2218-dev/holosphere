import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

import { type PairSummary, peakYear } from '../talent/talent-pair';
import { countOf, joinSummaries, type SummaryPart, summaryOf } from './summary';

export type PairSummaryLabels = Dictionary['summary']['pair'];

/**
 * Two talents' collabs in a sentence or two (#445, HU-pages-sp), under their names:
 * from when to when, how many (the big 回 number), and their busiest year (the
 * 年ごとの回数 chart's peak, said only when there is more than one year). Their
 * generations aren't said (owner, 2026-12-09). Empty when they have no collab.
 */
export function buildPairSummary(
  names: { first: string; second: string },
  summary: PairSummary,
  labels: PairSummaryLabels,
  format: { number: (value: number) => string; month: (iso: string) => string },
  locale: Locale,
): SummaryPart[] {
  if (summary.total === 0 || !summary.firstAt || !summary.lastAt) return [];
  const from = format.month(summary.firstAt);
  const to = format.month(summary.lastAt);
  const values = {
    a: names.first,
    b: names.second,
    total: countOf(summary.total, format.number, labels.total),
  };
  const head =
    from === to
      ? summaryOf(labels.rangeOne, { ...values, month: from })
      : summaryOf(labels.range, { ...values, from, to });
  const peak = summary.years.length > 1 ? peakYear(summary.years) : undefined;
  return joinSummaries(
    locale,
    head,
    peak
      ? summaryOf(labels.peak, { year: String(peak.year), count: format.number(peak.count) })
      : null,
  );
}
