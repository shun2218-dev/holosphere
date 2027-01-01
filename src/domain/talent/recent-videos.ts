import type { StreamFacts } from '../types';

/**
 * How many videos 「最近の動画」 shows on a talent's page (four of them on phones). Here
 * because the games further down leave the same ones out (#707).
 */
export const RECENT_VIDEOS_SHOWN = 6;

/** The ids of those videos, in the order `getTalentRecentStreams` reads them. */
export function recentVideoIds(own: readonly Pick<StreamFacts, 'id' | 'startedAt'>[]): string[] {
  return own
    .toSorted((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id))
    .slice(0, RECENT_VIDEOS_SHOWN)
    .map(({ id }) => id);
}
