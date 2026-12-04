import { groupSessions } from './collab/collab-sessions';
import type { GenerationId, Stream, Talent } from './types';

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

function push<K>(map: Map<K, Stream[]>, key: K, stream: Stream): void {
  const list = map.get(key);
  if (list) list.push(stream);
  else map.set(key, [stream]);
}

/**
 * Build an undirected, weighted collaboration graph from streams.
 *
 * - Only `collab` streams contribute edges; `solo` streams are ignored.
 * - Participant ids that don't resolve to a known talent are skipped (defensive
 *   against dirty data) rather than throwing, so one bad row can't blank the UI.
 * - Edge weight counts the **sessions** two talents shared (#426): their videos
 *   together, grouped by `groupSessions`, so one event streamed from several channels
 *   is one, and Shorts are left out. A pair with only Shorts together has no edge.
 * - `degree` is the count of distinct collaborators (edges); `sessionCount` is the
 *   number of sessions among all of the talent's collab videos.
 *
 * Nodes come back in `talents` order and edges sorted by (source, target). Pure and
 * deterministic.
 */
export function buildCollaborationGraph(
  talents: readonly Talent[],
  streams: readonly Stream[],
): CollaborationGraph {
  const talentById = new Map(talents.map((t) => [t.id, t]));

  // Each talent's collab videos, and each pair's: source -> (target -> videos).
  const byTalent = new Map<string, Stream[]>();
  const byPair = new Map<string, Map<string, Stream[]>>();

  for (const stream of streams) {
    if (stream.kind !== 'collab') continue;

    const known = Array.from(new Set(stream.participantIds)).filter((id) => talentById.has(id));
    if (known.length < 2) continue; // not actually a collaboration once cleaned

    for (const id of known) push(byTalent, id, stream);
    for (const [a, b] of unorderedPairs(known)) {
      const [source, target] = a < b ? [a, b] : [b, a];
      let row = byPair.get(source);
      if (!row) {
        row = new Map();
        byPair.set(source, row);
      }
      push(row, target, stream);
    }
  }

  const edges: GraphEdge[] = [];
  const collaborators = new Map<string, Set<string>>();
  const link = (from: string, to: string): void => {
    const set = collaborators.get(from);
    if (set) set.add(to);
    else collaborators.set(from, new Set([to]));
  };
  for (const [source, row] of byPair) {
    for (const [target, shared] of row) {
      const weight = groupSessions(shared).length;
      if (weight === 0) continue; // only Shorts together
      edges.push({ source, target, weight });
      link(source, target);
      link(target, source);
    }
  }
  edges.sort((x, y) =>
    x.source === y.source ? x.target.localeCompare(y.target) : x.source.localeCompare(y.source),
  );

  const nodes: GraphNode[] = talents.map((t) => ({
    id: t.id,
    label: t.name,
    generation: t.generation,
    color: t.color,
    degree: collaborators.get(t.id)?.size ?? 0,
    sessionCount: groupSessions(byTalent.get(t.id) ?? []).length,
  }));

  return { nodes, edges };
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
