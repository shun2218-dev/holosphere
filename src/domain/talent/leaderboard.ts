/**
 * Airtime leaderboard — the honest stand-in for "most popular" when the dataset
 * carries no audience metrics. Ranks talents by *hosted* live-minutes.
 *
 * Airtime is credited to the stream's host only: `durationMin` belongs to the
 * channel that aired it, so crediting every participant would count a collab's
 * minutes once per attendee. (A separate "collab appearances" metric could
 * credit participants without this double-counting.) A video of both owners of a
 * shared channel is in both their rows (#532), so never add the rows up.
 *
 * Pure and deterministic; results are sorted by live-minutes, then stream count,
 * then name, so ties are stable.
 */
import { videoOwnerIds } from '@/data/shared-channel';

import {
  BRANCHES,
  type BranchId,
  GENERATION_BRANCH,
  type GenerationId,
  type Stream,
  type Talent,
} from '../types';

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
 * One talent's hosted totals with **no display fields** — what the nightly rollup
 * stores (issue #190). Names and colors are resolved per request from the live,
 * locale-aware roster, so a snapshot never serves a stale or locale-frozen name.
 */
export interface AirtimeTotals {
  talentId: string;
  streamCount: number;
  liveMinutes: number;
}

/**
 * Rank precomputed hosted totals against a roster. Totals whose talent is not on the
 * roster are dropped (defensive: a departed talent's rollup row never renders), and
 * talents who hosted nothing are omitted — an empty leaderboard row carries no
 * information.
 *
 * The name tiebreak reads the roster's (already localized) `name`, so the ordering is
 * identical whether it comes from this path or from {@link buildAirtimeLeaderboard}.
 */
export function airtimeLeaderboardFromTotals(
  talents: readonly Talent[],
  totals: readonly AirtimeTotals[],
  options: AirtimeLeaderboardOptions = {},
): AirtimeEntry[] {
  const byId = new Map(talents.map((talent) => [talent.id, talent]));

  const ranked = totals
    .flatMap((row) => {
      const talent = byId.get(row.talentId);
      if (!talent || row.streamCount <= 0) return [];
      return [
        {
          talentId: talent.id,
          name: talent.name,
          color: talent.color,
          generation: talent.generation,
          streamCount: row.streamCount,
          liveMinutes: row.liveMinutes,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.liveMinutes - a.liveMinutes ||
        b.streamCount - a.streamCount ||
        a.name.localeCompare(b.name),
    );

  const limit = options.limit ?? 0;
  return limit > 0 ? ranked.slice(0, limit) : ranked;
}

/**
 * Rank talents by hosted airtime, straight from the streams. Folds the streams into
 * per-talent totals and hands them to {@link airtimeLeaderboardFromTotals}, so the
 * request-time path and the nightly rollup (#190) share one ranking rule rather than
 * two copies that can drift.
 */
export function buildAirtimeLeaderboard(
  talents: readonly Talent[],
  streams: readonly Stream[],
  options: AirtimeLeaderboardOptions = {},
): AirtimeEntry[] {
  const totals = new Map<string, AirtimeTotals>();
  for (const stream of streams) {
    for (const talentId of videoOwnerIds(stream)) {
      let entry = totals.get(talentId);
      if (!entry) {
        entry = { talentId, streamCount: 0, liveMinutes: 0 };
        totals.set(talentId, entry);
      }
      entry.streamCount += 1;
      entry.liveMinutes += Math.max(0, stream.durationMin);
    }
  }

  return airtimeLeaderboardFromTotals(talents, [...totals.values()], options);
}

/** One branch's airtime, for the collapsed 「全員の配信時間を見る」 (#419). */
export interface AirtimeBranch {
  branch: BranchId;
  /** By name, never by airtime (UI_SPEC principle 1). */
  entries: AirtimeEntry[];
}

/**
 * Group airtime by branch, in the order of `BRANCHES`, with each branch's talents in
 * name order. A branch with nobody in it is left out. Nothing here is a ranking: the
 * numbers are only shown next to each name.
 *
 * `sortNames` gives the name to order by, by talent id: the romanized names, because a
 * Japanese collator orders kanji by code point, not by how they are read
 * (「角巻わため」 would come before 「大神ミオ」 for no visible reason). Without one, the
 * shown name is used.
 */
export function airtimeByBranch(
  entries: readonly AirtimeEntry[],
  locale: string,
  sortNames?: ReadonlyMap<string, string>,
): AirtimeBranch[] {
  const collator = new Intl.Collator(sortNames ? 'en' : locale);
  const key = (entry: AirtimeEntry) => sortNames?.get(entry.talentId) ?? entry.name;
  return BRANCHES.flatMap((branch) => {
    const members = entries
      .filter((entry) => GENERATION_BRANCH[entry.generation] === branch)
      .sort((a, b) => collator.compare(key(a), key(b)) || a.talentId.localeCompare(b.talentId));
    return members.length > 0 ? [{ branch, entries: members }] : [];
  });
}
