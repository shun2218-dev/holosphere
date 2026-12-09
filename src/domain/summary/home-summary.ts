import { type SummaryPart, summaryOf } from './summary';

/**
 * The home page's one sentence (#445, HU-pages-sp), under the number links: what
 * you can search, with the すべての曲 link's own count. Empty with no songs yet.
 */
export function buildHomeSummary(
  template: string,
  songCount: number,
  number: (value: number) => string,
): SummaryPart[] {
  return songCount > 0 ? summaryOf(template, { count: number(songCount) }) : [];
}
