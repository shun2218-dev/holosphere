/**
 * The `/talents` directory's pure logic (epic #222, issue #224): filtering the
 * roster by name/branch and grouping it for display.
 *
 * **No-shaming rule (UI_SPEC):** the directory is a *finding aid*, never a
 * ranking. People who graduated or ended their activities are in one last
 * section. Inside each section, ordering is editorial — branch → generation →
 * debut date → name — and deliberately carries no metric. A talent's position
 * here says nothing about how they are doing.
 *
 * Pure and framework-free like every `src/domain` module: it takes the roster
 * rows and the already-parsed filter, never a Next.js request object.
 */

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
    return matchesTalentQuery(talent, filter.q ?? '');
  });
}

/**
 * Canonical display order *within* a branch: generation (debut order of the
 * unit), then debut date, then name — a stable tie-break so the same roster
 * always renders identically. Unknown generations sort last.
 */
export function compareTalents(a: Talent, b: Talent): number {
  const genA = GENERATION_ORDER.get(a.generation) ?? Number.MAX_SAFE_INTEGER;
  const genB = GENERATION_ORDER.get(b.generation) ?? Number.MAX_SAFE_INTEGER;
  if (genA !== genB) return genA - genB;
  if (a.debutDate !== b.debutDate) return a.debutDate < b.debutDate ? -1 : 1;
  return a.name.localeCompare(b.name);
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
 */
export function groupTalentsByBranch(talents: readonly Talent[]): TalentBranchGroup[] {
  const groups: TalentBranchGroup[] = [];
  for (const branch of BRANCHES) {
    const members = talents.filter((talent) => branchOf(talent) === branch).sort(compareTalents);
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
 * ordered by branch, generation and debut. Everyone is in exactly one section.
 */
export function groupTalentsIntoSections(
  talents: readonly Talent[],
  endedIds: ReadonlySet<string>,
): TalentSections {
  const ended = talents.filter((talent) => endedIds.has(talent.id));
  return {
    branches: groupTalentsByBranch(talents.filter((talent) => !endedIds.has(talent.id))),
    ended: groupTalentsByBranch(ended).flatMap((group) => group.talents),
  };
}

/**
 * Per-branch result counts for the filter chips — computed over the roster with
 * the *branch* constraint dropped (the query still applies), so each chip shows
 * how many results choosing it would yield, the way the music facets do.
 */
export function branchCounts(
  talents: readonly Talent[],
  filter: TalentDirectoryFilter = {},
): Record<BranchId, number> {
  const counts = { JP: 0, EN: 0, ID: 0 } satisfies Record<BranchId, number>;
  for (const talent of talents) {
    if (!matchesTalentQuery(talent, filter.q ?? '')) continue;
    counts[branchOf(talent)] += 1;
  }
  return counts;
}
