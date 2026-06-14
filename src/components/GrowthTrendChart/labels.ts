import type { Dictionary } from '@/i18n/types';

/**
 * Shared label contract for the Growth Trend chart family (server empty-state,
 * client loader, Recharts canvas). Kept in its own module — with no `'use client'`
 * and no React — so all three can import the type and the English defaults without
 * a circular dependency, mirroring how the other visualizations co-locate their
 * `Dictionary['…']` slice.
 */
export type GrowthChartLabels = Dictionary['growthChart'];

/** English source of truth — also the standalone default so the chart works alone. */
export const DEFAULT_GROWTH_LABELS: GrowthChartLabels = {
  emptyTitle: 'Not enough data yet',
  empty:
    'Growth trends appear here as views, likes, and comments are tracked over time — check back soon.',
  modeGroup: 'Chart metric',
  modeCumulative: 'Totals',
  modeVelocity: 'View velocity',
  seriesGroup: 'Series to plot',
  seriesViews: 'Views',
  seriesLikes: 'Likes',
  seriesComments: 'Comments',
  velocityUnit: 'views/day',
  velocityNote: 'Average views gained per day, over a {days}-day window.',
  noneSelected: 'Select at least one series to plot.',
  tableCaption: 'Tracked totals and view velocity by date',
  colDate: 'Date',
  summary: '+{gained} views across {videos} streams over {days} days',
  dataAsOf: 'Data as of {date}',
  sparklineAria: 'Recent view-growth trend',
};
