import { groupsOf } from '@/data/talent-groups';
import type { Dictionary } from '@/i18n/types';

import type { BranchMember } from '../branch/branch-view';
import type { GenerationId } from '../types';
import { countOf, type SummaryPart, summaryOf } from './summary';

export type BranchSummaryLabels = Dictionary['summary']['branch'];

/**
 * A branch in one sentence (#445, HU-pages-sp), under its name: how many active
 * talents (the 活動中の人数 number) in how many groups (the generations and units in
 * the list), from the first group to the newest, with the year it debuted. Empty
 * with no active member: the page then keeps its own line.
 *
 * @param members The active members in roster order, as the list shows them.
 * @param debutOf Each member's debut date (`YYYY-MM-DD`).
 * @param unitOf A group's name in the page's language, without the branch.
 */
export function buildBranchSummary(
  branch: string,
  members: readonly BranchMember[],
  debutOf: (talentId: string) => string | undefined,
  unitOf: (generation: GenerationId) => string,
  labels: BranchSummaryLabels,
  number: (value: number) => string,
): SummaryPart[] {
  if (members.length === 0) return [];
  // A set: someone in two groups (#654) adds no group that is already there.
  const groups = new Set(
    members.flatMap(({ talentId, generation }) => groupsOf({ id: talentId, generation })),
  );
  const first = members[0].generation;
  // The group of whoever debuted last; the roster order wins a tie.
  let newest = members[0];
  for (const member of members) {
    if ((debutOf(member.talentId) ?? '') > (debutOf(newest.talentId) ?? '')) newest = member;
  }
  const newestDebut = debutOf(newest.talentId);
  const values = {
    branch,
    count: countOf(members.length, number, labels.count),
    groups: countOf(groups.size, number, labels.groups),
    first: unitOf(first),
    last: unitOf(newest.generation),
    year: newestDebut ? newestDebut.slice(0, 4) : '',
  };
  if (groups.size === 1) return summaryOf(labels.one, values);
  if (newest.generation === first || !newestDebut) return summaryOf(labels.spread, values);
  return summaryOf(labels.range, values);
}
