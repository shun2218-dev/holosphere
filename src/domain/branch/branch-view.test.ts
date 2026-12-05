import { describe, expect, it } from 'vitest';

import { ENDED_IDS } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';

import { branchCounts, filterTalents, groupTalentsIntoSections } from '../talent/talent-directory';
import { BRANCHES, type GenerationId, type Stream, type Talent } from '../types';
import { buildBranchView } from './branch-view';

const talent = (id: string, generation: GenerationId, debutDate: string): Talent =>
  ({
    id,
    name: id,
    generation,
    debutDate,
    birthday: null,
    color: '#fff',
  }) as Talent;

const hosted = (id: string, hostId: string, durationMin: number): Stream =>
  ({
    id,
    title: id,
    hostId,
    startedAt: '2024-01-01T00:00:00Z',
    durationMin,
    kind: 'solo',
    participantIds: [hostId],
    tags: [],
  }) as Stream;

const roster = [
  talent('jp-late', 'gen5', '2020-08-01'),
  talent('jp-early', 'gen0', '2017-09-01'),
  talent('en-one', 'en_myth', '2020-09-12'),
];

const streams = [
  hosted('s1', 'jp-early', 60),
  hosted('s2', 'jp-late', 120),
  hosted('s3', 'en-one', 30),
];

/** Only the last test needs the roster file's order. */
const ORDER = new Map<string, number>();

/** Nobody has graduated, unless a test says so. */
const NONE: ReadonlySet<string> = new Set();

describe('buildBranchView', () => {
  it('keeps only the branch members', () => {
    expect(
      buildBranchView(roster, streams, 'JP', ORDER, NONE).members.map((m) => m.talentId),
    ).toEqual(['jp-early', 'jp-late']);
  });

  it('orders members the way the directory does — generation, then debut', () => {
    // `jp-late` debuted later and sits in a later generation, so it comes second
    // regardless of its input position.
    expect(
      buildBranchView(roster, streams, 'JP', ORDER, NONE).members.map((m) => m.talentId),
    ).toEqual(['jp-early', 'jp-late']);
  });

  it('carries no per-talent metric — a branch view must not rank its talents', () => {
    const [member] = buildBranchView(roster, streams, 'JP', ORDER, NONE).members;
    expect(Object.keys(member).sort()).toEqual(['generation', 'talentId']);
  });

  it('totals the branch’s hosted streams and minutes', () => {
    const view = buildBranchView(roster, streams, 'JP', ORDER, NONE);
    expect(view.streamCount).toBe(2);
    expect(view.liveMinutes).toBe(180);
  });

  it('counts only streams hosted by members', () => {
    expect(buildBranchView(roster, streams, 'EN', ORDER, NONE).streamCount).toBe(1);
  });

  it('returns an empty, zeroed view for a branch with no members', () => {
    expect(buildBranchView(roster, streams, 'ID', ORDER, NONE)).toEqual({
      branch: 'ID',
      members: [],
      ended: [],
      streamCount: 0,
      liveMinutes: 0,
    });
  });

  it('does not mutate the roster it was given', () => {
    const input = [...roster];
    buildBranchView(input, streams, 'JP', ORDER, NONE);
    expect(input.map((t) => t.id)).toEqual(roster.map((t) => t.id));
  });

  it('orders members who debuted on the same day by the roster file', () => {
    const sameDay = [talent('a', 'en_myth', '2020-09-12'), ...roster];
    const order = new Map([
      ['en-one', 0],
      ['a', 1],
    ]);
    const { members } = buildBranchView(sameDay, streams, 'EN', order, NONE);
    expect(members.map((m) => m.talentId)).toEqual(['en-one', 'a']);
  });

  describe('people who graduated or ended their activities (#429)', () => {
    const ended = new Set(['jp-early']);

    it('are not members, so they are not in the head count', () => {
      const view = buildBranchView(roster, streams, 'JP', ORDER, ended);
      expect(view.members.map((m) => m.talentId)).toEqual(['jp-late']);
      expect(view.ended.map((m) => m.talentId)).toEqual(['jp-early']);
    });

    it('are listed in roster order, and carry no metric either', () => {
      const all = new Set(['jp-early', 'jp-late']);
      const view = buildBranchView(roster, streams, 'JP', ORDER, all);
      expect(view.members).toEqual([]);
      expect(view.ended.map((m) => m.talentId)).toEqual(['jp-early', 'jp-late']);
      expect(Object.keys(view.ended[0]).sort()).toEqual(['generation', 'talentId']);
    });

    it('still count toward the branch’s streams and minutes', () => {
      const view = buildBranchView(roster, streams, 'JP', ORDER, ended);
      expect(view.streamCount).toBe(2);
      expect(view.liveMinutes).toBe(180);
    });

    it('are only taken from this branch', () => {
      const view = buildBranchView(roster, streams, 'EN', ORDER, ended);
      expect(view.members.map((m) => m.talentId)).toEqual(['en-one']);
      expect(view.ended).toEqual([]);
    });

    it('with the real roster, the head count matches the directory’s heading and chip', () => {
      for (const branch of BRANCHES) {
        const view = buildBranchView(TALENTS, [], branch, ROSTER_ORDER, ENDED_IDS);
        const sections = groupTalentsIntoSections(
          filterTalents(TALENTS, { branch }),
          ENDED_IDS,
          ROSTER_ORDER,
        );
        const heading = sections.branches.find((group) => group.branch === branch)?.talents ?? [];
        expect(view.members.map((m) => m.talentId)).toEqual(heading.map((t) => t.id));
        expect(view.ended.map((m) => m.talentId)).toEqual(sections.ended.map((t) => t.id));
        expect(view.members).toHaveLength(branchCounts(TALENTS, ENDED_IDS)[branch]);
      }
    });
  });
});
