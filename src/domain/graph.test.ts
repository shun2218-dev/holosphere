import { describe, expect, it } from 'vitest';

import { neighborsOf } from './graph';
import { buildCollaborationGraph } from './graph-build';
import type { Stream, Talent } from './types';

const talents: Talent[] = [
  {
    id: 'a',
    name: 'Aaa',
    generation: 'gen0',
    debutDate: '2018-01-01',
    birthday: null,
    color: '#111',
  },
  {
    id: 'b',
    name: 'Bbb',
    generation: 'gen0',
    debutDate: '2018-01-02',
    birthday: null,
    color: '#222',
  },
  {
    id: 'c',
    name: 'Ccc',
    generation: 'gen3',
    debutDate: '2019-01-01',
    birthday: null,
    color: '#333',
  },
];

function collab(id: string, participantIds: string[]): Stream {
  return {
    id,
    title: id,
    hostId: participantIds[0],
    startedAt: '2024-01-01T00:00:00Z',
    durationMin: 60,
    kind: 'collab',
    participantIds,
    tags: [],
  };
}

function solo(id: string, hostId: string): Stream {
  return { ...collab(id, [hostId]), kind: 'solo' };
}

describe('buildCollaborationGraph', () => {
  // #426: weights and node counts are sessions.
  it('counts one event streamed from several channels as one session', () => {
    const views = [
      { ...collab('v1', ['a', 'b', 'c']), hostId: 'a' },
      { ...collab('v2', ['a', 'b', 'c']), hostId: 'b' },
      { ...collab('v3', ['a', 'b', 'c']), hostId: 'c' },
    ];
    const g = buildCollaborationGraph(talents, views);
    expect(g.edges.map((e) => e.weight)).toEqual([1, 1, 1]);
    expect(g.nodes.map((n) => n.sessionCount)).toEqual([1, 1, 1]);
  });

  it('draws no edge for a pair with only Shorts together', () => {
    const g = buildCollaborationGraph(talents, [{ ...collab('s', ['a', 'b']), durationMin: 1 }]);
    expect(g.edges).toEqual([]);
    expect(g.nodes.map((n) => [n.degree, n.sessionCount])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });

  it('returns one node per talent, in input order', () => {
    const g = buildCollaborationGraph(talents, []);
    expect(g.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(g.edges).toEqual([]);
  });

  it('ignores solo streams entirely', () => {
    const g = buildCollaborationGraph(talents, [solo('s1', 'a'), solo('s2', 'b')]);
    expect(g.edges).toHaveLength(0);
    expect(g.nodes.every((n) => n.sessionCount === 0 && n.degree === 0)).toBe(true);
  });

  it('creates one undirected edge per pair with normalized endpoints', () => {
    const g = buildCollaborationGraph(talents, [collab('s1', ['b', 'a'])]);
    expect(g.edges).toEqual([{ source: 'a', target: 'b', weight: 1 }]);
  });

  it('accumulates weight across shared streams', () => {
    const g = buildCollaborationGraph(talents, [
      collab('s1', ['a', 'b']),
      collab('s2', ['a', 'b']),
    ]);
    expect(g.edges).toEqual([{ source: 'a', target: 'b', weight: 2 }]);
  });

  it('expands a 3-way collab into all three pairs', () => {
    const g = buildCollaborationGraph(talents, [collab('s1', ['a', 'b', 'c'])]);
    expect(g.edges).toEqual([
      { source: 'a', target: 'b', weight: 1 },
      { source: 'a', target: 'c', weight: 1 },
      { source: 'b', target: 'c', weight: 1 },
    ]);
  });

  it('computes degree as distinct collaborators and sessionCount as collab appearances', () => {
    const g = buildCollaborationGraph(talents, [
      collab('s1', ['a', 'b']),
      collab('s2', ['a', 'c']),
    ]);
    const a = g.nodes.find((n) => n.id === 'a')!;
    expect(a.degree).toBe(2); // b and c
    expect(a.sessionCount).toBe(2);
    const b = g.nodes.find((n) => n.id === 'b')!;
    expect(b.degree).toBe(1);
    expect(b.sessionCount).toBe(1);
  });

  it('de-duplicates repeated participant ids within a stream', () => {
    const g = buildCollaborationGraph(talents, [collab('s1', ['a', 'a', 'b'])]);
    expect(g.edges).toEqual([{ source: 'a', target: 'b', weight: 1 }]);
    expect(g.nodes.find((n) => n.id === 'a')!.sessionCount).toBe(1);
  });

  it('skips unknown participant ids without throwing', () => {
    const g = buildCollaborationGraph(talents, [collab('s1', ['a', 'ghost'])]);
    expect(g.edges).toHaveLength(0); // only one known participant remains
  });

  it('ignores a collab that has fewer than two known participants', () => {
    const g = buildCollaborationGraph(talents, [collab('s1', ['a', 'ghost', 'phantom'])]);
    expect(g.edges).toHaveLength(0);
    expect(g.nodes.find((n) => n.id === 'a')!.sessionCount).toBe(0);
  });
});

describe('neighborsOf', () => {
  it('returns collaborators regardless of edge direction', () => {
    const g = buildCollaborationGraph(talents, [
      collab('s1', ['a', 'b']),
      collab('s2', ['c', 'a']),
    ]);
    expect(neighborsOf(g, 'a')).toEqual(new Set(['b', 'c']));
    expect(neighborsOf(g, 'b')).toEqual(new Set(['a']));
    expect(neighborsOf(g, 'c')).toEqual(new Set(['a']));
  });

  it('returns an empty set for an isolated talent', () => {
    const g = buildCollaborationGraph(talents, []);
    expect(neighborsOf(g, 'a')).toEqual(new Set());
  });
});
