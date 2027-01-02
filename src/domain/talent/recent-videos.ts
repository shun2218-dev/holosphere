import type { StreamFacts } from '../types';

/**
 * How many videos 「最近の動画」 shows on a talent's page (four of them on phones). Here
 * because the games further down leave the same ones out (#707).
 */
export const RECENT_VIDEOS_SHOWN = 6;

/**
 * The ids of those videos. The database breaks a tie by its own text order, so every video
 * of the last one's moment is here: one too many is better than one shown twice.
 */
export function recentVideoIds(own: readonly Pick<StreamFacts, 'id' | 'startedAt'>[]): string[] {
  const times = own.map(({ startedAt }) => startedAt).sort((a, b) => b.localeCompare(a));
  const last = times[RECENT_VIDEOS_SHOWN - 1] ?? '';
  return own.filter(({ startedAt }) => startedAt >= last).map(({ id }) => id);
}
