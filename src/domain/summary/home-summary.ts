import { type SummaryPart, summaryOf } from './summary';

/**
 * The home page's one sentence (#445, HU-pages-sp), under the number links: what
 * you can search, with the すべての曲 link's own count ("1 song", "{count} songs").
 * Empty with no songs yet.
 */
export function buildHomeSummary(
  templates: { one: string; other: string },
  songCount: number,
  number: (value: number) => string,
): SummaryPart[] {
  if (songCount <= 0) return [];
  return summaryOf(songCount === 1 ? templates.one : templates.other, {
    count: number(songCount),
  });
}
