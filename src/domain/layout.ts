import type { CollaborationGraph, GraphNode } from './graph';
import { GENERATIONS, type GenerationId } from './types';

export interface PositionedNode extends GraphNode {
  x: number;
  y: number;
  /** Zero-based orbit (ring) index, inner = earlier generation. */
  orbit: number;
  /** Radius of this node's marker, scaled by collaboration volume. */
  radius: number;
}

export interface LayoutEdge {
  source: string;
  target: string;
  weight: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Quadratic-bezier control point, pulled toward the center for an arc. */
  cx: number;
  cy: number;
}

export interface OrbitalLayout {
  width: number;
  height: number;
  center: { x: number; y: number };
  /** Radius of each occupied orbit, inner-to-outer. */
  orbits: number[];
  nodes: PositionedNode[];
  edges: LayoutEdge[];
}

export interface OrbitalLayoutOptions {
  width?: number;
  height?: number;
  /** Padding between the outermost orbit and the viewport edge. */
  padding?: number;
  /** Marker radius for a node with no collaborations. */
  minNodeRadius?: number;
  /** Marker radius for the most-collaborative node. */
  maxNodeRadius?: number;
}

const DEFAULTS = {
  width: 720,
  height: 720,
  padding: 64,
  minNodeRadius: 6,
  maxNodeRadius: 22,
} as const;

const generationRank = (g: GenerationId): number => GENERATIONS.indexOf(g);

/**
 * Deterministic "orbital" layout: talents sit on concentric rings grouped by
 * generation (inner ring = earliest gen), evenly distributed by angle and
 * ordered by id so the result is stable for a given input. Node marker size
 * scales with collaboration volume (`sessionCount`); edges become bezier arcs
 * bowed toward the center.
 *
 * Pure and side-effect free — no randomness, no time — which makes the geometry
 * exhaustively unit-testable without snapshot fragility.
 */
export function computeOrbitalLayout(
  graph: CollaborationGraph,
  options: OrbitalLayoutOptions = {},
): OrbitalLayout {
  const { width, height, padding, minNodeRadius, maxNodeRadius } = {
    ...DEFAULTS,
    ...options,
  };
  const center = { x: width / 2, y: height / 2 };

  // Group nodes by generation, keeping only generations that actually appear.
  const byGeneration = new Map<GenerationId, GraphNode[]>();
  for (const node of graph.nodes) {
    const list = byGeneration.get(node.generation) ?? [];
    list.push(node);
    byGeneration.set(node.generation, list);
  }
  const occupiedGenerations = Array.from(byGeneration.keys()).sort(
    (a, b) => generationRank(a) - generationRank(b),
  );

  const ringCount = occupiedGenerations.length;
  // Reserve room for the largest marker so the outermost ring's nodes stay fully
  // inside the viewport rather than clipping at the edge.
  const maxRadius = Math.max(0, Math.min(width, height) / 2 - padding - maxNodeRadius);
  // Evenly spaced rings; a single ring sits at the mid radius rather than 0.
  const orbits = occupiedGenerations.map((_, index) =>
    ringCount === 1 ? maxRadius * 0.6 : maxRadius * ((index + 1) / ringCount),
  );

  const maxSessionCount = graph.nodes.reduce((max, n) => Math.max(max, n.sessionCount), 0);
  const scaleRadius = (sessionCount: number): number => {
    if (maxSessionCount === 0) return minNodeRadius;
    const t = sessionCount / maxSessionCount;
    return minNodeRadius + t * (maxNodeRadius - minNodeRadius);
  };

  const positioned = new Map<string, PositionedNode>();
  const nodes: PositionedNode[] = [];

  occupiedGenerations.forEach((generation, orbitIndex) => {
    const ringRadius = orbits[orbitIndex];
    const ringNodes = byGeneration
      .get(generation)!
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id));
    const step = (Math.PI * 2) / ringNodes.length;
    // Offset alternate rings so neighbours don't align radially — purely visual,
    // still fully deterministic.
    const angleOffset = orbitIndex * (Math.PI / ringCount);

    ringNodes.forEach((node, i) => {
      const angle = i * step + angleOffset;
      const x = center.x + ringRadius * Math.cos(angle);
      const y = center.y + ringRadius * Math.sin(angle);
      const placed: PositionedNode = {
        ...node,
        x,
        y,
        orbit: orbitIndex,
        radius: scaleRadius(node.sessionCount),
      };
      positioned.set(node.id, placed);
      nodes.push(placed);
    });
  });

  const edges: LayoutEdge[] = graph.edges
    .map((edge) => {
      const a = positioned.get(edge.source);
      const b = positioned.get(edge.target);
      if (!a || !b) return null;
      // Bow the arc toward the center by pulling the midpoint inward.
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const cx = midX + (center.x - midX) * 0.35;
      const cy = midY + (center.y - midY) * 0.35;
      return {
        source: edge.source,
        target: edge.target,
        weight: edge.weight,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        cx,
        cy,
      } satisfies LayoutEdge;
    })
    .filter((e): e is LayoutEdge => e !== null);

  return { width, height, center, orbits, nodes, edges };
}
