/**
 * Cross-branch discovery (epic #153, issue #176) — groups one song's versions by
 * the **host's** hololive branch (JP / EN / ID) so the song hub can
 * surface when a song has travelled across the org. Pure and framework-free like
 * every `src/domain/` builder.
 *
 * Design decisions:
 *   - **Attribution is by host, not participants.** A JP singer's cover with an
 *     EN guest is a JP-branch version — the branch is the channel the version
 *     lives on, not everyone who appears. This keeps the grouping honest and the
 *     colour relay (P4) meaningful.
 *   - **Only cross-branch songs qualify.** Fewer than two distinct branches →
 *     empty result, and the page renders nothing (no single-branch "spread"
 *     section, which would be noise).
 *   - **No ranking, ever (no-shaming).** Branches come back in the canonical
 *     `BRANCHES` order, and each branch's singers in the order they first
 *     posted the song — never by view count or version count.
 *   - **Roster gaps are dropped.** A version whose host is unknown to the roster
 *     has no attributable branch, so it is skipped rather than guessed.
 */

import { videoOwnerIds } from '@/data/shared-channel';

import { BRANCHES, type BranchId, GENERATION_BRANCH, type Talent } from '../types';
import type { MusicVideo } from '../video/music';
import { chronoCompare } from './song-lineage';

/** One singer within a branch group — id + brand colour; the page resolves the name. */
export interface CrossBranchTalent {
  id: string;
  /** Brand colour (hex) for the dot — part of the domain model, not i18n. */
  color: string;
}

/** One branch's slice of a cross-branch song. */
export interface CrossBranchGroup {
  branch: BranchId;
  /** Distinct hosts in this branch, in the order they first sang the song. */
  talents: CrossBranchTalent[];
  /** How many versions this branch hosts (may exceed `talents.length`). */
  versionCount: number;
}

/**
 * Group `videos` by host branch, returning the groups in canonical `BRANCHES`
 * order. Returns `[]` when the song spans fewer than two branches (nothing
 * cross-branch to show) or when no host is attributable to the roster.
 */
export function crossBranchOf(
  videos: readonly MusicVideo[],
  roster: readonly Talent[],
): CrossBranchGroup[] {
  const byId = new Map(roster.map((talent) => [talent.id, talent]));

  // Chronological pass so "first to sing it in this branch" ordering falls out.
  const ordered = [...videos].sort(chronoCompare);

  interface Accum {
    versionCount: number;
    talentIds: string[];
    seen: Set<string>;
  }
  const groups = new Map<BranchId, Accum>();

  for (const video of ordered) {
    const host = byId.get(video.hostId);
    if (!host) continue; // unattributable branch — drop rather than guess
    const branch = GENERATION_BRANCH[host.generation];

    let accum = groups.get(branch);
    if (!accum) {
      accum = { versionCount: 0, talentIds: [], seen: new Set() };
      groups.set(branch, accum);
    }
    accum.versionCount += 1;
    // One version, even when it is both owners' of a shared channel.
    for (const id of videoOwnerIds(video)) {
      if (accum.seen.has(id) || !byId.has(id)) continue;
      accum.seen.add(id);
      accum.talentIds.push(id);
    }
  }

  if (groups.size < 2) return [];

  const result: CrossBranchGroup[] = [];
  for (const branch of BRANCHES) {
    const accum = groups.get(branch);
    if (!accum) continue;
    result.push({
      branch,
      versionCount: accum.versionCount,
      talents: accum.talentIds.map((id) => ({
        id,
        color: byId.get(id)?.color ?? '#a1a1aa',
      })),
    });
  }
  return result;
}
