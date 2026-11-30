import { describe, expect, it } from 'vitest';

import { normalizeTagName } from '@/domain/tag/tag-view';

import { TALENTS } from './hololive';
import { AMBIGUOUS_FULL_NAMES, REVIEWED_NAME_TAGS, TALENT_NAME_TAGS } from './talent-name-tags';

const fullNames = TALENTS.flatMap(({ name, nameJp }) => (nameJp ? [name, nameJp] : [name]));

describe('TALENT_NAME_TAGS', () => {
  it('has every full name except the ambiguous ones, and every reviewed name', () => {
    expect([...TALENT_NAME_TAGS, ...AMBIGUOUS_FULL_NAMES].sort()).toEqual(
      [...fullNames, ...REVIEWED_NAME_TAGS.map(({ tag }) => tag)].sort(),
    );
  });

  it('has no empty name, and no name twice', () => {
    const names = TALENT_NAME_TAGS.map(normalizeTagName);
    expect(names.length).toBeGreaterThan(0);
    expect(names).not.toContain('');
    expect(new Set(names).size).toBe(names.length);
  });

  it('only leaves ambiguous names that are in the roster', () => {
    expect(AMBIGUOUS_FULL_NAMES.filter((name) => !fullNames.includes(name))).toEqual([]);
  });
});

describe('REVIEWED_NAME_TAGS', () => {
  it.each(REVIEWED_NAME_TAGS)('says who $tag is, with evidence', ({ talentId, evidence }) => {
    expect(TALENTS.map(({ id }) => id)).toContain(talentId);
    expect(evidence).toMatch(/^\/ja\/tags\/\S+ on \d{4}-\d{2}-\d{2}: \d+ streams?, /);
  });
});
