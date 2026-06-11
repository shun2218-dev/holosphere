import type { GenerationId, Stream, Talent } from './types';

export interface GraphNode {
  id: string;
  label: string;
  generation: GenerationId;
  color: string;
  /** Number of distinct collaborators across all collab streams. */
  degree: number;
  /** Number of collab streams this talent participated in. */
  streamCount: number;
}

export interface GraphEdge {
  /** Endpoint ids, always normalized so `source < target` lexicographically. */
  source: string;
  target: string;
  /** Number of collab streams the two talents shared. */
  weight: number;
}

export interface CollaborationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Distinct, order-independent unordered pairs from a list of ids. */
function unorderedPairs(ids: readonly string[]): Array<[string, string]> {
  const unique = Array.from(new Set(ids));
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < unique.length; i += 1) {
    for (let j = i + 1; j < unique.length; j += 1) {
      pairs.push([unique[i], unique[j]]);
    }
  }
  return pairs;
}

/**
 * Build an undirected, weighted collaboration graph from streams.
 *
 * - Only `collab` streams contribute edges; `solo` streams are ignored.
 * - Participant ids that don't resolve to a known talent are skipped (defensive
 *   against dirty data) rather than throwing, so one bad row can't blank the UI.
 * - Edge weight counts how many distinct streams two talents shared. Duplicate
 *   participant ids within a single stream are de-duplicated first.
 * - `degree` is the count of distinct collaborators; `streamCount` is the number
 *   of collab streams the talent appeared in.
 *
 * Edges are keyed by nested maps (source -> target -> weight) so there is no
 * fragile string-delimiter encoding. The function is pure and deterministic:
 * nodes come back in `talents` order and edges are sorted by (source, target).
 */
export function buildCollaborationGraph(
  talents: readonly Talent[],
  streams: readonly Stream[],
): CollaborationGraph {
  const talentById = new Map(talents.map((t) => [t.id, t]));

  const collaborators = new Map<string, Set<string>>();
  const streamCounts = new Map<string, number>();
  // source -> (target -> weight), with source < target lexicographically.
  const edgeWeights = new Map<string, Map<string, number>>();

  const bumpEdge = (source: string, target: string): void => {
    let row = edgeWeights.get(source);
    if (!row) {
      row = new Map<string, number>();
      edgeWeights.set(source, row);
    }
    row.set(target, (row.get(target) ?? 0) + 1);
  };

  for (const stream of streams) {
    if (stream.kind !== 'collab') continue;

    const known = Array.from(new Set(stream.participantIds)).filter((id) => talentById.has(id));
    if (known.length < 2) continue; // not actually a collaboration once cleaned

    for (const id of known) {
      streamCounts.set(id, (streamCounts.get(id) ?? 0) + 1);
      if (!collaborators.has(id)) collaborators.set(id, new Set());
    }

    for (const [a, b] of unorderedPairs(known)) {
      const [source, target] = a < b ? [a, b] : [b, a];
      bumpEdge(source, target);
      collaborators.get(a)!.add(b);
      collaborators.get(b)!.add(a);
    }
  }

  const nodes: GraphNode[] = talents.map((t) => ({
    id: t.id,
    label: t.name,
    generation: t.generation,
    color: t.color,
    degree: collaborators.get(t.id)?.size ?? 0,
    streamCount: streamCounts.get(t.id) ?? 0,
  }));

  const edges: GraphEdge[] = [];
  for (const [source, row] of edgeWeights) {
    for (const [target, weight] of row) {
      edges.push({ source, target, weight });
    }
  }
  edges.sort((x, y) =>
    x.source === y.source ? x.target.localeCompare(y.target) : x.source.localeCompare(y.source),
  );

  return { nodes, edges };
}

/**
 * Restrict a graph to a set of visible talent ids: keep only those nodes and the
 * edges whose *both* endpoints are visible. Node stats (`degree`/`streamCount`)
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

/** Ids of the talents that share at least one collab stream with `talentId`. */
export function neighborsOf(graph: CollaborationGraph, talentId: string): Set<string> {
  const result = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.source === talentId) result.add(edge.target);
    else if (edge.target === talentId) result.add(edge.source);
  }
  return result;
}
