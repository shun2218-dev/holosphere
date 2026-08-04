import type { CategoryCount } from './talent-profile';

/** One band of the content-mix bar: a category with its share of the talent's streams. */
export interface ContentMixSegment extends CategoryCount {
  /** Share of the talent's streams, 0–100. `0` when the talent has no streams at all. */
  percent: number;
}

/**
 * The content-mix bar's geometry: each category with its share of the total.
 *
 * The page computed this inline — a `reduce` for the total plus a division
 * repeated per segment, with the divide-by-zero guard written into the JSX
 * `style` attribute. Sharing this shape means the bar and its accessible
 * description cannot disagree about what the segments are.
 *
 * A talent with no streams yields every segment at `0` rather than `NaN`: an
 * empty bar is honest, a `NaN%` width is broken layout.
 */
export function buildContentMix(categories: readonly CategoryCount[]): ContentMixSegment[] {
  const total = categories.reduce((sum, c) => sum + c.count, 0);
  return categories.map((c) => ({ ...c, percent: total === 0 ? 0 : (c.count / total) * 100 }));
}
