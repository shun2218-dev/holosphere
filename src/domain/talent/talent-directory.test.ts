import { describe, expect, it } from 'vitest';

import { ENDED_ACTIVITIES } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';

import { BRANCHES, GENERATIONS, type GenerationId, type Talent } from '../types';
import {
  branchCounts,
  branchOf,
  compareByDebut,
  compareTalents,
  filterTalents,
  groupDebutSpan,
  groupTalentsByBranch,
  groupTalentsIntoSections,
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

/** For tests where nobody debuted on the same day as someone else in their generation. */
const NO_ORDER = new Map<string, number>();

describe('branchOf', () => {
  it('derives the branch from the generation', () => {
    expect(branchOf({ generation: 'gen3' })).toBe('JP');
    expect(branchOf({ generation: 'regloss' })).toBe('JP');
    expect(branchOf({ generation: 'en_promise' })).toBe('EN');
    expect(branchOf({ generation: 'id_gen2' })).toBe('ID');
  });

  it('puts ASOBI★MAWARI-TAI! in JP, right after FLOW GLOW', () => {
    expect(branchOf({ generation: 'asobimawaritai' })).toBe('JP');
    expect(GENERATIONS.indexOf('asobimawaritai')).toBe(GENERATIONS.indexOf('flowglow') + 1);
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
      'ao',
    ]);
  });

  it('filters by generation or unit (#427)', () => {
    expect(filterTalents(ROSTER, { group: 'gen3' }).map((t) => t.id)).toEqual(['pekora']);
    expect(filterTalents(ROSTER, { group: 'asobimawaritai' })).toEqual([]);
  });

  it('puts someone in two groups in both lists, and once in every other (#654)', () => {
    const count = (filter: Parameters<typeof filterTalents>[1]) =>
      filterTalents(TALENTS, filter).filter(({ id }) => id === 'fubuki').length;
    expect(count({ group: 'gen1' })).toBe(1);
    expect(count({ group: 'gamers' })).toBe(1);
    expect(count({ group: 'gen2' })).toBe(0);
    expect(count({ branch: 'JP' })).toBe(1);
    expect(count({})).toBe(1);
  });

  it('leaves every other group as it was (#654)', () => {
    for (const group of GENERATIONS.filter((id) => id !== 'gen1')) {
      expect(filterTalents(TALENTS, { group })).toEqual(
        TALENTS.filter(({ generation }) => generation === group),
      );
    }
  });

  it('combines branch and query as AND', () => {
    expect(filterTalents(ROSTER, { branch: 'JP', q: 'peko' }).map((t) => t.id)).toEqual(['pekora']);
    expect(filterTalents(ROSTER, { branch: 'EN', q: 'peko' })).toEqual([]);
  });
});

describe('compareTalents', () => {
  it('orders by generation first', () => {
    const sorted = [...ROSTER].sort((a, b) => compareTalents(a, b, NO_ORDER)).map((t) => t.id);
    expect(sorted.indexOf('sora')).toBeLessThan(sorted.indexOf('fubuki'));
    expect(sorted.indexOf('fubuki')).toBeLessThan(sorted.indexOf('pekora'));
  });

  it('orders by debut date next, then by the roster file, never by name or ID', () => {
    const a = talent('zzz', 'gen3', { debutDate: '2019-01-01' });
    const b = talent('aaa', 'gen3', { debutDate: '2019-06-01' });
    const order = new Map([
      ['aaa', 1],
      ['zzz', 0],
    ]);
    const reversed = new Map([
      ['aaa', 0],
      ['zzz', 1],
    ]);
    expect(compareTalents(a, b, reversed)).toBeLessThan(0);

    const sameDay = talent('aaa', 'gen3', { debutDate: '2019-01-01' });
    expect(compareTalents(a, sameDay, order)).toBeLessThan(0);
    expect(compareTalents(a, sameDay, reversed)).toBeGreaterThan(0);
  });
});

describe('groupTalentsByBranch', () => {
  it('groups in canonical branch order and sorts within each group', () => {
    const groups = groupTalentsByBranch(ROSTER, NO_ORDER);
    expect(groups.map((g) => g.branch)).toEqual(['JP', 'EN', 'ID']);
    expect(groups[0].talents.map((t) => t.id)).toEqual(['sora', 'fubuki', 'pekora', 'ao']);
  });

  it('omits branches with no members so a filtered view has no hollow headings', () => {
    const groups = groupTalentsByBranch(filterTalents(ROSTER, { branch: 'EN' }), NO_ORDER);
    expect(groups.map((g) => g.branch)).toEqual(['EN']);
  });

  it('returns nothing for an empty roster', () => {
    expect(groupTalentsByBranch([], NO_ORDER)).toEqual([]);
  });
});

describe('groupTalentsIntoSections', () => {
  const ids = (talents: readonly Talent[]) => talents.map((t) => t.id);

  it('puts the given talents last, by branch, generation, then debut', () => {
    const roster = [
      talent('ollie', 'id_gen2'),
      talent('kronii', 'en_promise'),
      talent('marine', 'gen3', { debutDate: '2019-08-11' }),
      talent('pekora', 'gen3', { debutDate: '2019-07-17' }),
      talent('fubuki', 'gamers'),
      // Debuted last, but in the first generation.
      talent('sora', 'gen0', { debutDate: '2025-01-01' }),
    ];
    const { branches, ended } = groupTalentsIntoSections(
      roster,
      new Set(['ollie', 'kronii', 'marine', 'pekora', 'sora']),
      NO_ORDER,
    );
    expect(branches.map((g) => [g.branch, ids(g.talents)])).toEqual([['JP', ['fubuki']]]);
    expect(ids(ended)).toEqual(['sora', 'pekora', 'marine', 'kronii', 'ollie']);
  });

  it('orders one group by debut, then the roster file, whoever has another group (#654)', () => {
    const listOf = (group: GenerationId) => {
      const { branches, ended } = groupTalentsIntoSections(
        filterTalents(TALENTS, { group }),
        new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId)),
        ROSTER_ORDER,
        group,
      );
      return [...branches.flatMap((section) => section.talents), ...ended];
    };
    // Aki, Matsuri and Fubuki debuted on the same day; Haato the day after.
    expect(ids(listOf('gen1')).slice(0, 4)).toEqual([
      'aki-rosenthal',
      'natsuiro-matsuri',
      'fubuki',
      'akai-haato',
    ]);
    expect(groupDebutSpan(listOf('gen1'))).toEqual({ from: '2018-06-01', to: '2018-06-02' });
    expect(ids(listOf('gamers'))).toEqual(['fubuki', 'mio', 'nekomata-okayu', 'korone']);
  });

  it('keeps Fubuki first in Gamers, once, in the whole list (#654)', () => {
    const jp = ids(groupTalentsByBranch(TALENTS, ROSTER_ORDER)[0].talents);
    expect(jp.filter((id) => id === 'fubuki')).toHaveLength(1);
    expect(jp[jp.indexOf('fubuki') + 1]).toBe('mio');
  });

  it('leaves out sections with nobody in them', () => {
    const [sora] = ROSTER;
    expect(groupTalentsIntoSections([sora], new Set(['sora']), NO_ORDER)).toEqual({
      branches: [],
      ended: [sora],
    });
    expect(groupTalentsIntoSections([sora], new Set(['pekora']), NO_ORDER)).toEqual({
      branches: [{ branch: 'JP', talents: [sora] }],
      ended: [],
    });
    expect(groupTalentsIntoSections([], new Set(['sora']), NO_ORDER)).toEqual({
      branches: [],
      ended: [],
    });
  });

  describe('with the real roster', () => {
    const endedIds = new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId));
    const shown = (talents: readonly Talent[]) => {
      const { branches, ended } = groupTalentsIntoSections(talents, endedIds, ROSTER_ORDER);
      return [...branches.flatMap((group) => group.talents), ...ended];
    };

    it('shows all 78 people exactly once', () => {
      expect(shown(TALENTS)).toHaveLength(78);
      expect(ids(shown(TALENTS)).sort()).toEqual(ids(TALENTS).sort());
      expect(new Set(ids(groupTalentsIntoSections(TALENTS, endedIds, ROSTER_ORDER).ended))).toEqual(
        endedIds,
      );
    });

    it.each([
      {},
      { q: 'a' },
      { q: 'クロヱ' },
    ])('shows as many people as each filter and the last section count, for %o', (filter) => {
      const counts = branchCounts(TALENTS, endedIds, filter);
      for (const branch of BRANCHES) {
        const people = shown(filterTalents(TALENTS, { ...filter, branch }));
        // The chip counts the people in the branch's own section, not the last one (#429).
        expect(people.filter((t) => !endedIds.has(t.id))).toHaveLength(counts[branch]);
        expect(people.filter((t) => branchOf(t) !== branch)).toEqual([]);
        // The last section's own number, which would be 0 with everyone in a branch.
        const { ended } = groupTalentsIntoSections(
          filterTalents(TALENTS, { ...filter, branch }),
          endedIds,
          ROSTER_ORDER,
        );
        expect(ended).toHaveLength(people.filter((t) => endedIds.has(t.id)).length);
      }
    });
  });
});

describe('branchCounts', () => {
  it('counts every branch when unfiltered', () => {
    expect(branchCounts(ROSTER, new Set())).toEqual({ JP: 4, EN: 1, ID: 1 });
  });

  it('applies the query but ignores the branch, so each chip shows its own yield', () => {
    expect(branchCounts(ROSTER, new Set(), { q: 'peko', branch: 'EN' })).toEqual({
      JP: 1,
      EN: 0,
      ID: 0,
    });
  });
});

describe('branchCounts: active people only (#429)', () => {
  it('leaves out people who graduated or ended their activities', () => {
    expect(branchCounts(ROSTER, new Set(['sora', 'kronii']))).toEqual({ JP: 3, EN: 0, ID: 1 });
  });

  it('with the real roster, says the number in each section heading', () => {
    const endedIds = new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId));
    const counts = branchCounts(TALENTS, endedIds);
    const { branches } = groupTalentsIntoSections(TALENTS, endedIds, ROSTER_ORDER);
    for (const group of branches) expect(counts[group.branch]).toBe(group.talents.length);
    expect(counts).toEqual({ JP: 43, EN: 15, ID: 9 });
  });
});

describe('compareByDebut', () => {
  it('is a consistent total order, with people in the roster file and not in it', () => {
    const ids = ['known-2', 'a', 'known-1', 'Z', 'known-0', '_'];
    const people = ['2020-01-02', '2020-01-01'].flatMap((debutDate) =>
      ids.map((id) => ({ id, debutDate })),
    );
    const order = new Map([
      ['known-0', 0],
      ['known-1', 1],
      ['known-2', 2],
    ]);
    const sign = (a: (typeof people)[number], b: (typeof people)[number]) =>
      Math.sign(compareByDebut(a, b, order));

    for (const a of people) {
      for (const b of people) {
        expect(sign(a, b) === 0).toBe(a === b);
        expect(sign(a, b) + sign(b, a)).toBe(0);
        for (const c of people) {
          if (sign(a, b) < 0 && sign(b, c) < 0) expect(sign(a, c)).toBe(-1);
        }
      }
    }
    const sameDay = ['known-0', 'known-1', 'known-2', 'Z', '_', 'a'];
    const sorted = people.toSorted(sign);
    expect(sorted.map(({ id }) => id)).toEqual([...sameDay, ...sameDay]);
    expect(sorted[0].debutDate).toBe('2020-01-01');
  });
});

describe('groupDebutSpan (#427)', () => {
  it('is the first and last debut, whatever the order', () => {
    expect(
      groupDebutSpan([
        { debutDate: '2026-09-25' },
        { debutDate: '2026-09-24' },
        { debutDate: '2026-09-25' },
      ]),
    ).toEqual({ from: '2026-09-24', to: '2026-09-25' });
  });

  it('is null for nobody', () => {
    expect(groupDebutSpan([])).toBeNull();
  });
});
