import { branchOf, compareTalents, type RosterOrder } from '../talent/talent-directory';
import type { BranchId, Stream, Talent } from '../types';

/** One member of a branch, in the order the roster presents them. */
export interface BranchMember {
  talentId: string;
  /** Generation/unit label key — members are grouped under it on the page. */
  generation: Talent['generation'];
}

export interface BranchView {
  branch: BranchId;
  /** Members in roster order (see `compareTalents`) — never by a metric. */
  members: BranchMember[];
  /** Streams hosted by anyone in the branch. */
  streamCount: number;
  /** Total hosted minutes across the branch. */
  liveMinutes: number;
}

/**
 * Everything one branch's view shows: who is in it and how much it has streamed.
 *
 * A branch is a **scoped composition**, not a new aggregate — membership comes
 * from `branchOf` (the same derivation the directory uses, so the two can never
 * disagree about who belongs where) and the activity figures are a filter over
 * the cached stream slice.
 *
 * **Ordering is load-bearing.** Members come back in roster order — the same
 * `compareTalents` the directory sorts by (generation, debut, roster file) — and
 * carry no per-talent metric at all. Ranking the talents inside a branch is
 * exactly what the no-shaming rule forbids (`docs/OOUI_MODEL.md` §6.1), and the
 * cheapest way to guarantee it is to not compute the numbers.
 *
 * The branch-level totals are about the *branch*, which is not a person.
 */
export function buildBranchView(
  talents: readonly Talent[],
  streams: readonly Stream[],
  branch: BranchId,
  rosterOrder: RosterOrder,
): BranchView {
  const members = [...talents]
    .filter((talent) => branchOf(talent) === branch)
    .sort((a, b) => compareTalents(a, b, rosterOrder))
    .map((talent) => ({ talentId: talent.id, generation: talent.generation }));

  const memberIds = new Set(members.map((member) => member.talentId));
  let streamCount = 0;
  let liveMinutes = 0;
  for (const stream of streams) {
    if (!memberIds.has(stream.hostId)) continue;
    streamCount += 1;
    liveMinutes += stream.durationMin;
  }

  return { branch, members, streamCount, liveMinutes };
}
