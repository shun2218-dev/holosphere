import { describe, expect, it } from 'vitest';

import { GENERATION_BRANCH } from '@/domain/types';

import { TALENTS } from './hololive';
import { groupsOf, isInGroup, SECOND_GROUP } from './talent-groups';

const find = (id: string) => {
  const talent = TALENTS.find((entry) => entry.id === id);
  if (!talent) throw new Error(`No talent ${id}`);
  return talent;
};

describe('groupsOf (#654)', () => {
  it('gives Fubuki both groups, the 1st generation first', () => {
    expect(groupsOf(find('fubuki'))).toEqual(['gen1', 'gamers']);
    expect(isInGroup(find('fubuki'), 'gen1')).toBe(true);
    expect(isInGroup(find('fubuki'), 'gamers')).toBe(true);
    expect(isInGroup(find('fubuki'), 'gen2')).toBe(false);
  });

  it('gives everyone else only their own', () => {
    for (const talent of TALENTS.filter(({ id }) => id !== 'fubuki')) {
      expect(groupsOf(talent), talent.id).toEqual([talent.generation]);
    }
  });

  it('says a group once when both are the same', () => {
    expect(groupsOf({ id: 'fubuki', generation: 'gen1' })).toEqual(['gen1']);
  });

  it('has only people in the roster, with both groups in one branch', () => {
    for (const [id, group] of Object.entries(SECOND_GROUP)) {
      expect(GENERATION_BRANCH[group]).toBe(GENERATION_BRANCH[find(id).generation]);
    }
  });
});
