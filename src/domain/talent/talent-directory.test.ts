import { describe, expect, it } from 'vitest';
import type { GenerationId, Talent } from '../types';
import {
  branchCounts,
  branchOf,
  compareTalents,
  filterTalents,
  groupTalentsByBranch,
  matchesTalentQuery,
} from './talent-directory';

const talent = (id: string, generation: GenerationId, overrides: Partial<Talent> = {}): Talent => ({
  id,
  name: id,
  generation,
  debutDate: '2020-01-01',
  birthday: null,
  color: '#ffffff',
  ...overrides,
});

const ROSTER: Talent[] = [
  talent('sora', 'gen0', { debutDate: '2017-09-07', nameJp: 'ときのそら' }),
  talent('fubuki', 'gamers', { debutDate: '2018-06-01', nameJp: '白上フブキ' }),
  talent('pekora', 'gen3', { debutDate: '2019-07-17', nameJp: '兎田ぺこら' }),
  talent('kronii', 'en_promise', { debutDate: '2021-08-23' }),
  talent('ollie', 'id_gen2', { debutDate: '2020-12-04' }),
  talent('ao', 'regloss', { debutDate: '2023-09-09' }),
];

describe('branchOf', () => {
  it('derives the branch from the generation', () => {
    expect(branchOf({ generation: 'gen3' })).toBe('JP');
    expect(branchOf({ generation: 'regloss' })).toBe('DEV_IS');
    expect(branchOf({ generation: 'en_promise' })).toBe('EN');
    expect(branchOf({ generation: 'id_gen2' })).toBe('ID');
  });
});

describe('matchesTalentQuery', () => {
  it('matches case-insensitively on the canonical name', () => {
    expect(matchesTalentQuery({ name: 'Pekora', nameJp: null }, 'PEK')).toBe(true);
    expect(matchesTalentQuery({ name: 'Pekora', nameJp: null }, 'sora')).toBe(false);
  });

  it('matches the Japanese name too, so either locale finds the same talent', () => {
    expect(matchesTalentQuery({ name: 'Fubuki', nameJp: '白上フブキ' }, 'フブキ')).toBe(true);
    expect(matchesTalentQuery({ name: 'Fubuki', nameJp: '白上フブキ' }, 'ふぶき')).toBe(true);
    expect(matchesTalentQuery({ name: 'Fubuki', nameJp: null }, 'ＦＵＢＵＫＩ')).toBe(true);
  });

  it('treats a blank or whitespace-only query as no constraint', () => {
    expect(matchesTalentQuery({ name: 'Sora', nameJp: null }, '')).toBe(true);
    expect(matchesTalentQuery({ name: 'Sora', nameJp: null }, '   ')).toBe(true);
  });
});

describe('filterTalents', () => {
  it('returns the whole roster for an empty filter', () => {
    expect(filterTalents(ROSTER)).toHaveLength(ROSTER.length);
  });

  it('filters by branch', () => {
    expect(filterTalents(ROSTER, { branch: 'JP' }).map((t) => t.id)).toEqual([
      'sora',
      'fubuki',
      'pekora',
    ]);
  });

  it('combines branch and query as AND', () => {
    expect(filterTalents(ROSTER, { branch: 'JP', q: 'peko' }).map((t) => t.id)).toEqual(['pekora']);
    expect(filterTalents(ROSTER, { branch: 'EN', q: 'peko' })).toEqual([]);
  });
});

describe('compareTalents', () => {
  it('orders by generation first', () => {
    const sorted = [...ROSTER].sort(compareTalents).map((t) => t.id);
    expect(sorted.indexOf('sora')).toBeLessThan(sorted.indexOf('fubuki'));
    expect(sorted.indexOf('fubuki')).toBeLessThan(sorted.indexOf('pekora'));
  });

  it('breaks ties on debut date, then name', () => {
    const a = talent('zzz', 'gen3', { debutDate: '2019-01-01' });
    const b = talent('aaa', 'gen3', { debutDate: '2019-06-01' });
    expect(compareTalents(a, b)).toBeLessThan(0);

    const sameDay = talent('aaa', 'gen3', { debutDate: '2019-01-01' });
    expect(compareTalents(a, sameDay)).toBeGreaterThan(0);
  });
});

describe('groupTalentsByBranch', () => {
  it('groups in canonical branch order and sorts within each group', () => {
    const groups = groupTalentsByBranch(ROSTER);
    expect(groups.map((g) => g.branch)).toEqual(['JP', 'DEV_IS', 'EN', 'ID']);
    expect(groups[0].talents.map((t) => t.id)).toEqual(['sora', 'fubuki', 'pekora']);
  });

  it('omits branches with no members so a filtered view has no hollow headings', () => {
    const groups = groupTalentsByBranch(filterTalents(ROSTER, { branch: 'EN' }));
    expect(groups.map((g) => g.branch)).toEqual(['EN']);
  });

  it('returns nothing for an empty roster', () => {
    expect(groupTalentsByBranch([])).toEqual([]);
  });
});

describe('branchCounts', () => {
  it('counts every branch when unfiltered', () => {
    expect(branchCounts(ROSTER)).toEqual({ JP: 3, DEV_IS: 1, EN: 1, ID: 1 });
  });

  it('applies the query but ignores the branch, so each chip shows its own yield', () => {
    expect(branchCounts(ROSTER, { q: 'peko', branch: 'EN' })).toEqual({
      JP: 1,
      DEV_IS: 0,
      EN: 0,
      ID: 0,
    });
  });
});
