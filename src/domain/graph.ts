/**
 * The collaboration graph's shape. Building it (`graph-build.ts`) reads the collab-count
 * rule and its tag lists, so it lives apart. The collab view no longer draws the whole
 * graph (#491); its node counts are who the view suggests (`collab-suggestions.ts`), and
 * its edges pin the ego map's counts (`ego-map.test.ts`).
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
