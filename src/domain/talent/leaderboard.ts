/**
 * Airtime leaderboard — the honest stand-in for "most popular" when the dataset
 * carries no audience metrics. Ranks talents by *hosted* live-minutes.
 *
 * Airtime is credited to the stream's host only: `durationMin` belongs to the
 * channel that aired it, so crediting every participant would count a collab's
 * minutes once per attendee. (A separate "collab appearances" metric could
 * credit participants without this double-counting.)
 *
 * Pure and deterministic; results are sorted by live-minutes, then stream count,
 * then name, so ties are stable.
 */
import type { GenerationId, Stream, Talent } from '../types';

export interface AirtimeEntry {
  talentId: string;
  name: string;
  color: string;
  generation: GenerationId;
  /** Streams hosted by this talent. */
  streamCount: number;
  /** Total hosted minutes (sum of `durationMin` over hosted streams). */
  liveMinutes: number;
}

export interface AirtimeLeaderboardOptions {
  /** Keep only the top N entries. Omit or pass <= 0 to keep everyone active. */
  limit?: number;
}

/**
 * Rank talents by hosted airtime. Talents who hosted nothing are omitted (an
 * empty leaderboard row carries no information).
 */
export function buildAirtimeLeaderboard(
  talents: readonly Talent[],
  streams: readonly Stream[],
  options: AirtimeLeaderboardOptions = {},
): AirtimeEntry[] {
  const byId = new Map<string, AirtimeEntry>();
  for (const talent of talents) {
    byId.set(talent.id, {
      talentId: talent.id,
      name: talent.name,
      color: talent.color,
      generation: talent.generation,
      streamCount: 0,
      liveMinutes: 0,
    });
  }

  for (const stream of streams) {
    const entry = byId.get(stream.hostId);
    if (!entry) continue; // host not in the roster (defensive)
    entry.streamCount += 1;
    entry.liveMinutes += Math.max(0, stream.durationMin);
  }

  const ranked = Array.from(byId.values())
    .filter((entry) => entry.streamCount > 0)
    .sort(
      (a, b) =>
        b.liveMinutes - a.liveMinutes ||
        b.streamCount - a.streamCount ||
        a.name.localeCompare(b.name),
    );

  const limit = options.limit ?? 0;
  return limit > 0 ? ranked.slice(0, limit) : ranked;
}
