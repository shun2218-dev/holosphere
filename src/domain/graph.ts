/**
 * The collaboration graph's shape, and the helpers the client view uses on it.
 * Building it (`graph-build.ts`) reads the collab-count rule and its tag lists, so it
 * lives apart: the `'use client'` `CollaborationGraph` imports only this module.
 */
import type { GenerationId } from './types';

export interface GraphNode {
  id: string;
  label: string;
  generation: GenerationId;
  color: string;
  /** Number of distinct collaborators: the talents they share an edge with. */
  degree: number;
  /**
   * Collabs this talent was in, counted as sessions (#426): one event streamed from
   * several channels is one, and Shorts are left out.
   */
  sessionCount: number;
}

export interface GraphEdge {
  /** Endpoint ids, always normalized so `source < target` lexicographically. */
  source: string;
  target: string;
  /**
   * Collabs the two shared, counted as sessions: the talent page's count for the pair
   * (`buildTalentProfile`, `collab/collab-sessions.ts`). Always at least 1.
   */
  weight: number;
}

export interface CollaborationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/**
 * Restrict a graph to a set of visible talent ids: keep only those nodes and the
 * edges whose *both* endpoints are visible. Node stats (`degree`/`sessionCount`)
 * are left untouched — they describe each talent's full collaboration history,
 * not the visible subset, so the details card stays accurate while hidden.
 */
export function filterGraph(
  graph: CollaborationGraph,
  visibleIds: ReadonlySet<string>,
): CollaborationGraph {
  const nodes = graph.nodes.filter((node) => visibleIds.has(node.id));
  const edges = graph.edges.filter(
    (edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target),
  );
  return { nodes, edges };
}

/** Ids of the talents that share at least one collab session with `talentId`. */
export function neighborsOf(graph: CollaborationGraph, talentId: string): Set<string> {
  const result = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.source === talentId) result.add(edge.target);
    else if (edge.target === talentId) result.add(edge.source);
  }
  return result;
}
