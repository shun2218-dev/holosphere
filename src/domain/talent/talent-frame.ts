/**
 * The frame of a talent's page (#385): its sections, in the order they appear, and
 * the numbers in its summary.
 */

/** The sections of the main column, in page order. Each is also the section's `id`. */
export const TALENT_SECTIONS = [
  'songs',
  'views',
  'moments',
  'recent',
  'direction',
  'games',
  'collab',
] as const;

export type TalentSectionId = (typeof TALENT_SECTIONS)[number];

export interface TocItem {
  id: TalentSectionId;
  label: string;
}

/**
 * The table of contents: only the sections that have something to show, in page
 * order, whatever order `present` lists them in.
 */
export function talentTocItems(
  present: Partial<Record<TalentSectionId, boolean>>,
  labels: Record<TalentSectionId, string>,
): TocItem[] {
  return TALENT_SECTIONS.filter((id) => present[id]).map((id) => ({ id, label: labels[id] }));
}

/** A number split for display: the figure large, its unit small. */
export interface StatValue {
  value: string;
  unit: string;
}

/** The growth rollup's window when it has no points yet (`buildGrowthSeries`' default). */
const GROWTH_WINDOW_DAYS = 90;

/**
 * Views gained over the growth series, and over how many days: the series can be
 * shorter than its 90-day window, and the label says the real span. A drop (videos
 * taken down, YouTube correcting counts) is shown as 0, not as negative views.
 * Null views when there is no series yet.
 */
export function recentViewGain(series: {
  hasData: boolean;
  viewsGained: number | null;
  spanDays: number;
}): { views: number | null; days: number } {
  if (!series.hasData || series.viewsGained === null || series.spanDays < 1) {
    return { views: null, days: GROWTH_WINDOW_DAYS };
  }
  return { views: Math.max(0, series.viewsGained), days: series.spanDays };
}

/**
 * Views gained, signed and compact: `+4,977` and `万` in Japanese, `+49.8` and `M`
 * in English. `—` with no unit when unknown.
 */
export function formatViewsGained(views: number | null, locale: string): StatValue {
  if (views === null) return { value: '—', unit: '' };
  const parts = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
    useGrouping: 'always',
  }).formatToParts(views);
  return {
    value: parts
      .filter((part) => part.type !== 'compact' && part.type !== 'literal')
      .map((part) => part.value)
      .join(''),
    unit: parts
      .filter((part) => part.type === 'compact')
      .map((part) => part.value)
      .join(''),
  };
}

/** A count with grouping: `1,144`. */
export function formatWholeCount(count: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(count);
}

/** Minutes as whole hours: `1,324`. */
export function formatHours(minutes: number, locale: string): string {
  return formatWholeCount(Math.round(minutes / 60), locale);
}
