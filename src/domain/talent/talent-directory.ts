/**
 * The `/talents` directory's pure logic (epic #222, issue #224): filtering the
 * roster by name/branch and grouping it for display.
 *
 * **No-shaming rule (UI_SPEC):** the directory is a *finding aid*, never a
 * ranking. People who graduated or ended their activities are in one last
 * section. Inside each section, ordering is editorial — branch → generation →
 * debut date → roster file — and deliberately carries no metric. A talent's
 * position here says nothing about how they are doing.
 *
 * Pure and framework-free like every `src/domain` module: it takes the roster
 * rows and the already-parsed filter, never a Next.js request object.
 */

import { isInGroup } from '@/data/talent-groups';
import {
  BRANCHES,
  type BranchId,
  GENERATION_BRANCH,
  GENERATIONS,
  type GenerationId,
  type Talent,
} from '../types';
import { normalizeForSearch } from '../video/music';

/** URL-expressible directory state. Absent keys mean "no constraint". */
export interface TalentDirectoryFilter {
  /** Free-text name query; matched case-insensitively against both names. */
  q?: string;
  /** Restrict to one branch. */
  branch?: BranchId;
  /**
   * Restrict to one generation or unit (#427): where the unit name on a talent's
   * page leads. Someone in two groups is in both lists (#654). Shown with its own heading instead of the search and the tabs.
   */
  group?: GenerationId;
}

/** Position of each generation in the canonical roster order. */
const GENERATION_ORDER = new Map<GenerationId, number>(GENERATIONS.map((gen, i) => [gen, i]));

/** The branch a talent belongs to, derived from their generation/unit. */
export function branchOf(talent: Pick<Talent, 'generation'>): BranchId {
  return GENERATION_BRANCH[talent.generation];
}

/**
 * Does the talent's name match `query`? Both the canonical and the Japanese name
 * are searched, so "Fubuki" and "フブキ" find the same person regardless of the
 * active locale. Folded like the video search (case, width, kana); a blank query matches everything.
 */
export function matchesTalentQuery(
  talent: Pick<Talent, 'name' | 'nameJp'>,
  query: string,
): boolean {
  const needle = normalizeForSearch(query);
  if (!needle) return true;
  if (normalizeForSearch(talent.name).includes(needle)) return true;
  return talent.nameJp ? normalizeForSearch(talent.nameJp).includes(needle) : false;
}

/** Apply the URL filter to the roster. Order is preserved; sorting is a separate step. */
export function filterTalents(
  talents: readonly Talent[],
  filter: TalentDirectoryFilter = {},
): Talent[] {
  return talents.filter((talent) => {
    if (filter.branch && branchOf(talent) !== filter.branch) return false;
    if (filter.group && !isInGroup(talent, filter.group)) return false;
    return matchesTalentQuery(talent, filter.q ?? '');
  });
}

/** Each talent's position in the roster file, by ID (`src/data/roster-order.ts`). */
export type RosterOrder = ReadonlyMap<string, number>;

/**
 * Debut date, then position in the roster file. People who aren't in the file come
 * after those who are, by ID. IDs are compared by code unit, not `localeCompare`,
 * which can differ between computers.
 */
export function compareByDebut(
  a: Pick<Talent, 'id' | 'debutDate'>,
  b: Pick<Talent, 'id' | 'debutDate'>,
  rosterOrder: RosterOrder,
): number {
  if (a.debutDate !== b.debutDate) return a.debutDate < b.debutDate ? -1 : 1;
  const positionA = rosterOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER;
  const positionB = rosterOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER;
  if (positionA !== positionB) return positionA - positionB;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * Canonical display order *within* a branch: generation (debut order of the
 * unit), then {@link compareByDebut}, which `getTalents()` uses too. Unknown
 * generations sort last.
 */
export function compareTalents(a: Talent, b: Talent, rosterOrder: RosterOrder): number {
  const genA = GENERATION_ORDER.get(a.generation) ?? Number.MAX_SAFE_INTEGER;
  const genB = GENERATION_ORDER.get(b.generation) ?? Number.MAX_SAFE_INTEGER;
  if (genA !== genB) return genA - genB;
  return compareByDebut(a, b, rosterOrder);
}

/** One branch's section of the directory. */
export interface TalentBranchGroup {
  branch: BranchId;
  talents: Talent[];
}

/**
 * Group the (already filtered) roster into branch sections in canonical branch
 * order. Empty branches are omitted, so a filtered view never renders a hollow
 * heading.
 *
 * With `group`, `talents` is that one group's list: ordered by {@link compareByDebut}
 * alone, so someone whose `generation` is their other group isn't put last (#654).
 */
export function groupTalentsByBranch(
  talents: readonly Talent[],
  rosterOrder: RosterOrder,
  group?: GenerationId,
): TalentBranchGroup[] {
  const compare = group ? compareByDebut : compareTalents;
  const groups: TalentBranchGroup[] = [];
  for (const branch of BRANCHES) {
    const members = talents
      .filter((talent) => branchOf(talent) === branch)
      .sort((a, b) => compare(a, b, rosterOrder));
    if (members.length > 0) groups.push({ branch, talents: members });
  }
  return groups;
}

/** The directory's sections, in display order. */
export interface TalentSections {
  branches: TalentBranchGroup[];
  /** People who graduated or ended their activities, in one last section. */
  ended: Talent[];
}

/**
 * Group by branch, but put the talents in `endedIds` in one last section, also
 * ordered by branch, generation, debut and roster file. Everyone is in exactly one
 * section. `group`: as in {@link groupTalentsByBranch}.
 */
export function groupTalentsIntoSections(
  talents: readonly Talent[],
  endedIds: ReadonlySet<string>,
  rosterOrder: RosterOrder,
  group?: GenerationId,
): TalentSections {
  const ended = talents.filter((talent) => endedIds.has(talent.id));
  return {
    branches: groupTalentsByBranch(
      talents.filter((talent) => !endedIds.has(talent.id)),
      rosterOrder,
      group,
    ),
    ended: groupTalentsByBranch(ended, rosterOrder, group).flatMap((section) => section.talents),
  };
}

/**
 * Per-branch result counts for the filter chips — computed over the roster with
 * the *branch* constraint dropped (the query still applies), so each chip shows
 * how many results choosing it would yield, the way the music facets do.
 *
 * Only **active** people are counted: the talents in `endedIds` are left out, so a
 * chip says the same number as its branch's heading and its branch page (#429).
 * The people left out are still listed, in the last section.
 */
export function branchCounts(
  talents: readonly Talent[],
  endedIds: ReadonlySet<string>,
  filter: TalentDirectoryFilter = {},
): Record<BranchId, number> {
  const counts = { JP: 0, EN: 0, ID: 0 } satisfies Record<BranchId, number>;
  for (const talent of talents) {
    if (endedIds.has(talent.id)) continue;
    if (!matchesTalentQuery(talent, filter.q ?? '')) continue;
    counts[branchOf(talent)] += 1;
  }
  return counts;
}

/**
 * The first and last debut date among `talents` (`YYYY-MM-DD`), for the heading of
 * one unit's list (#427). Null when there is nobody.
 */
export function groupDebutSpan(
  talents: readonly Pick<Talent, 'debutDate'>[],
): { from: string; to: string } | null {
  if (talents.length === 0) return null;
  const dates = talents.map((talent) => talent.debutDate).sort();
  return { from: dates[0], to: dates[dates.length - 1] };
}
