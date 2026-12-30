import { isInGroup } from '@/data/talent-groups';

import {
  branchOf,
  compareByDebut,
  compareTalents,
  groupDebutSpan,
  type RosterOrder,
} from '../talent/talent-directory';
import {
  type BranchId,
  GENERATION_BRANCH,
  GENERATIONS,
  type GenerationId,
  type Talent,
} from '../types';

/** One member of a branch, in the order the roster presents them. */
export interface BranchMember {
  talentId: string;
  /** Their place in the order. For the label, use `talentAffiliationLabel` (#654). */
  generation: Talent['generation'];
}

/** What one talent hosted, each video under one host only. */
export interface HostTotals {
  hostId: string;
  streamCount: number;
  liveMinutes: number;
}

/** One group of a branch, for 「グループ」 on its page (#651). */
export interface BranchGroup {
  id: GenerationId;
  /** The year its first member debuted, whether or not they are still active. */
  year: string;
  /** Its active members, by debut, then roster file. */
  members: Talent[];
}

export interface BranchView {
  branch: BranchId;
  /**
   * Active members in roster order (see `compareTalents`) — never by a metric.
   * Their number is the branch's head count, the same as on `/talents` (#429).
   */
  members: BranchMember[];
  /**
   * People who graduated or ended their activities, in the same order. They are
   * shown in their own section and are not in the head count.
   */
  ended: BranchMember[];
  /** Streams hosted by anyone in the branch, including the people in `ended`. */
  streamCount: number;
  /** Total hosted minutes across the branch, including the people in `ended`. */
  liveMinutes: number;
}

/**
 * Everything one branch's view shows: who is in it and how much it has streamed.
 *
 * A branch is a **scoped composition**, not a new aggregate — membership comes
 * from `branchOf` (the same derivation the directory uses, so the two can never
 * disagree about who belongs where) and the activity figures are a sum over
 * each host's totals.
 *
 * **Ordering is load-bearing.** Members come back in roster order — the same
 * `compareTalents` the directory sorts by (generation, debut, roster file) — and
 * carry no per-talent metric at all. Ranking the talents inside a branch is
 * exactly what the no-shaming rule forbids (`docs/OOUI_MODEL.md` §6.1), and the
 * cheapest way to guarantee it is to not compute the numbers.
 *
 * People in `endedIds` (graduated or ended their activities) go in `ended`, split
 * the same way `groupTalentsIntoSections` splits the directory, so the branch page
 * and the directory agree on who is active. The stream totals still count them:
 * those streams are part of the branch's history.
 *
 * The branch-level totals are about the *branch*, which is not a person.
 */
export function buildBranchView(
  talents: readonly Talent[],
  totals: readonly HostTotals[],
  branch: BranchId,
  rosterOrder: RosterOrder,
  endedIds: ReadonlySet<string>,
): BranchView {
  const everyone = [...talents]
    .filter((talent) => branchOf(talent) === branch)
    .sort((a, b) => compareTalents(a, b, rosterOrder))
    .map((talent) => ({ talentId: talent.id, generation: talent.generation }));
  const members = everyone.filter((member) => !endedIds.has(member.talentId));
  const ended = everyone.filter((member) => endedIds.has(member.talentId));

  const memberIds = new Set(everyone.map((member) => member.talentId));
  let streamCount = 0;
  let liveMinutes = 0;
  for (const host of totals) {
    if (!memberIds.has(host.hostId)) continue;
    streamCount += host.streamCount;
    liveMinutes += host.liveMinutes;
  }

  return { branch, members, ended, streamCount, liveMinutes };
}

/**
 * The branch's groups in roster order, each with its active members. Someone in two groups
 * is in both (#654), so never add the lists up. A group with nobody active is left out, as
 * it is from the count in the page's sentence (`buildBranchSummary`).
 */
export function buildBranchGroups(
  talents: readonly Talent[],
  branch: BranchId,
  rosterOrder: RosterOrder,
  endedIds: ReadonlySet<string>,
): BranchGroup[] {
  return GENERATIONS.filter((id) => GENERATION_BRANCH[id] === branch).flatMap((id) => {
    const everyone = talents.filter((talent) => isInGroup(talent, id));
    const members = everyone
      .filter((talent) => !endedIds.has(talent.id))
      .sort((a, b) => compareByDebut(a, b, rosterOrder));
    const debut = groupDebutSpan(everyone);
    if (members.length === 0 || !debut) return [];
    return [{ id, year: debut.from.slice(0, 4), members }];
  });
}
