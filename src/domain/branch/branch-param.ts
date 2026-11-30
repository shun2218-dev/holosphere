/**
 * The `?branch=` URL codec, shared by the music catalog (`music-url.ts`) and the
 * talent directory (`talent-url.ts`). One grammar in one place, so `?branch=jp`
 * means the same thing everywhere and the two codecs cannot drift apart.
 */

import { BRANCHES, type BranchId } from '../types';

/** Canonical {@link BranchId} → its lowercase URL value. */
export const BRANCH_PARAM: Record<BranchId, string> = {
  JP: 'jp',
  EN: 'en',
  ID: 'id',
};

const BRANCH_BY_PARAM = new Map<string, BranchId>([
  ...BRANCHES.map((branch) => [BRANCH_PARAM[branch], branch] as const),
  // Merged into JP. Links shared before that still carry it; new ones never do.
  ['dev_is', 'JP'],
]);

/** Parse a raw `?branch=` value; `undefined` when absent or unrecognized. */
export function parseBranchParam(value: string | undefined): BranchId | undefined {
  return value ? BRANCH_BY_PARAM.get(value.toLowerCase()) : undefined;
}

/**
 * Locale-prefixed path to one branch's view. Built from {@link BRANCH_PARAM} so
 * the path segment and the `?branch=` filter value are always the same token —
 * one branch, one spelling.
 */
export function branchPath(lang: string, branch: BranchId): string {
  return `/${lang}/branches/${BRANCH_PARAM[branch]}`;
}
