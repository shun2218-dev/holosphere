import { describe, expect, it } from 'vitest';

import type { GenerationId, Stream, Talent } from '../types';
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

describe('buildBranchView', () => {
  it('keeps only the branch members', () => {
    expect(buildBranchView(roster, streams, 'JP', ORDER).members.map((m) => m.talentId)).toEqual([
      'jp-early',
      'jp-late',
    ]);
  });

  it('orders members the way the directory does — generation, then debut', () => {
    // `jp-late` debuted later and sits in a later generation, so it comes second
    // regardless of its input position.
    expect(buildBranchView(roster, streams, 'JP', ORDER).members.map((m) => m.talentId)).toEqual([
      'jp-early',
      'jp-late',
    ]);
  });

  it('carries no per-talent metric — a branch view must not rank its talents', () => {
    const [member] = buildBranchView(roster, streams, 'JP', ORDER).members;
    expect(Object.keys(member).sort()).toEqual(['generation', 'talentId']);
  });

  it('totals the branch’s hosted streams and minutes', () => {
    const view = buildBranchView(roster, streams, 'JP', ORDER);
    expect(view.streamCount).toBe(2);
    expect(view.liveMinutes).toBe(180);
  });

  it('counts only streams hosted by members', () => {
    expect(buildBranchView(roster, streams, 'EN', ORDER).streamCount).toBe(1);
  });

  it('returns an empty, zeroed view for a branch with no members', () => {
    expect(buildBranchView(roster, streams, 'ID', ORDER)).toEqual({
      branch: 'ID',
      members: [],
      streamCount: 0,
      liveMinutes: 0,
    });
  });

  it('does not mutate the roster it was given', () => {
    const input = [...roster];
    buildBranchView(input, streams, 'JP', ORDER);
    expect(input.map((t) => t.id)).toEqual(roster.map((t) => t.id));
  });

  it('orders members who debuted on the same day by the roster file', () => {
    const sameDay = [talent('a', 'en_myth', '2020-09-12'), ...roster];
    const order = new Map([
      ['en-one', 0],
      ['a', 1],
    ]);
    const { members } = buildBranchView(sameDay, streams, 'EN', order);
    expect(members.map((m) => m.talentId)).toEqual(['en-one', 'a']);
  });
});
