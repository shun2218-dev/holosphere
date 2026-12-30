import { ENDED_IDS } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { buildBranchGroups, buildBranchView } from '@/domain/branch/branch-view';
import type { BranchId } from '@/domain/types';
import { affiliationParts } from '@/i18n/affiliation-label';
import type { Locale } from '@/i18n/config';
import { localizedTalentName } from '@/i18n/talent-name';

import type { BranchPerson } from './BranchPeople';

/** Real people for the stories of a branch's page, as the page builds them. */
export function person(id: string, locale: Locale): BranchPerson {
  const talent = TALENTS.find((one) => one.id === id);
  if (!talent) throw new Error(`${id} isn't in the roster`);
  return {
    id,
    name: localizedTalentName(talent, locale),
    color: talent.color,
    picture: TALENT_PICTURES.find(({ talentId }) => talentId === id),
    href: `/${locale}/talents/${id}`,
  };
}

export const groupsOfBranch = (branch: BranchId, locale: Locale) =>
  buildBranchGroups(TALENTS, branch, ROSTER_ORDER, ENDED_IDS).map((group) => ({
    id: group.id,
    name: affiliationParts(group.id, locale).unit,
    year: group.year,
    href: `/${locale}/talents?group=${group.id}`,
    members: group.members.map(({ id }) => person(id, locale)),
  }));

export const endedOfBranch = (branch: BranchId, locale: Locale) =>
  buildBranchView(TALENTS, [], branch, ROSTER_ORDER, ENDED_IDS).ended.map(({ talentId }) =>
    person(talentId, locale),
  );

/** The lines a name is written on, to check that none is a single letter. */
export function linesOf(element: Element): string[] {
  const lines = new Map<number, string>();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (let at = 0; at < text.length; at += 1) {
      if (text[at] === ' ') continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      const top = Math.round(range.getBoundingClientRect().top);
      lines.set(top, (lines.get(top) ?? '') + text[at]);
    }
  }
  return [...lines.values()];
}

/** One person with neither a picture nor a real name. */
export const NO_PICTURE: BranchPerson = {
  id: 'invented',
  name: '架空・ナガイナマエノタレント',
  color: '#4FB286',
  href: '/ja/talents/invented',
};
