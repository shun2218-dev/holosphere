import { describe, expect, it } from 'vitest';

import { buildCollaborationGraph } from './graph-build';
import { computeOrbitalLayout } from './layout';
import type { Stream, Talent } from './types';

const talents: Talent[] = [
  {
    id: 'a',
    name: 'A',
    generation: 'gen0',
    debutDate: '2018-01-01',
    birthday: null,
    color: '#111',
  },
  {
    id: 'b',
    name: 'B',
    generation: 'gen0',
    debutDate: '2018-01-02',
    birthday: null,
    color: '#222',
  },
  {
    id: 'c',
    name: 'C',
    generation: 'gen3',
    debutDate: '2019-01-01',
    birthday: null,
    color: '#333',
  },
  {
    id: 'd',
    name: 'D',
    generation: 'gen3',
    debutDate: '2019-01-02',
    birthday: null,
    color: '#444',
  },
];

const collab = (id: string, participantIds: string[]): Stream => ({
  id,
  title: id,
  hostId: participantIds[0],
  startedAt: '2024-01-01T00:00:00Z',
  durationMin: 60,
  kind: 'collab',
  participantIds,
  tags: [],
});

describe('computeOrbitalLayout', () => {
  const graph = buildCollaborationGraph(talents, [
    collab('s1', ['a', 'c']),
    collab('s2', ['a', 'c']),
  ]);

  it('positions every node and keeps node count stable', () => {
    const layout = computeOrbitalLayout(graph);
    expect(layout.nodes).toHaveLength(4);
    expect(new Set(layout.nodes.map((n) => n.id))).toEqual(new Set(['a', 'b', 'c', 'd']));
  });

  it('is deterministic for identical input', () => {
    const a = computeOrbitalLayout(graph, { width: 600, height: 600 });
    const b = computeOrbitalLayout(graph, { width: 600, height: 600 });
    expect(a).toEqual(b);
  });

  it('creates one ring per occupied generation, inner = earlier gen', () => {
    const layout = computeOrbitalLayout(graph);
    expect(layout.orbits).toHaveLength(2); // gen0 + gen3
    expect(layout.orbits[0]).toBeLessThan(layout.orbits[1]);
    const gen0Orbit = layout.nodes.find((n) => n.id === 'a')!.orbit;
    const gen3Orbit = layout.nodes.find((n) => n.id === 'c')!.orbit;
    expect(gen0Orbit).toBe(0);
    expect(gen3Orbit).toBe(1);
  });

  it('places nodes on their ring radius around the center', () => {
    const layout = computeOrbitalLayout(graph, { width: 600, height: 600 });
    const node = layout.nodes.find((n) => n.id === 'a')!;
    const dist = Math.hypot(node.x - layout.center.x, node.y - layout.center.y);
    expect(dist).toBeCloseTo(layout.orbits[node.orbit], 6);
  });

  it('keeps every node marker (center ± radius) within the viewport', () => {
    const layout = computeOrbitalLayout(graph, {
      width: 500,
      height: 500,
      padding: 40,
      maxNodeRadius: 22,
    });
    for (const n of layout.nodes) {
      expect(n.x - n.radius).toBeGreaterThanOrEqual(0);
      expect(n.x + n.radius).toBeLessThanOrEqual(500);
      expect(n.y - n.radius).toBeGreaterThanOrEqual(0);
      expect(n.y + n.radius).toBeLessThanOrEqual(500);
    }
  });

  it('scales marker radius with collaboration volume', () => {
    const layout = computeOrbitalLayout(graph, {
      minNodeRadius: 5,
      maxNodeRadius: 20,
    });
    const a = layout.nodes.find((n) => n.id === 'a')!; // most collaborative
    const b = layout.nodes.find((n) => n.id === 'b')!; // isolated
    expect(a.radius).toBeGreaterThan(b.radius);
    expect(b.radius).toBeCloseTo(5, 6);
    expect(a.radius).toBeCloseTo(20, 6);
  });

  it('derives an edge for each graph edge with endpoints matching node positions', () => {
    const layout = computeOrbitalLayout(graph);
    expect(layout.edges).toHaveLength(1);
    const edge = layout.edges[0];
    const a = layout.nodes.find((n) => n.id === edge.source)!;
    const c = layout.nodes.find((n) => n.id === edge.target)!;
    expect(edge.x1).toBe(a.x);
    expect(edge.y1).toBe(a.y);
    expect(edge.x2).toBe(c.x);
    expect(edge.y2).toBe(c.y);
    expect(edge.weight).toBe(2);
  });

  it('handles a single-generation dataset without dividing by zero', () => {
    const singleGen = buildCollaborationGraph([talents[0], talents[1]], [collab('s1', ['a', 'b'])]);
    const layout = computeOrbitalLayout(singleGen);
    expect(layout.orbits).toHaveLength(1);
    expect(layout.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
  });
});
