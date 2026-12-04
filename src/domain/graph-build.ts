/**
 * Builds the collaboration graph (`graph.ts` has its shape). Server side only: it
 * counts sessions with `collab/collab-sessions.ts`, whose tag lists must not reach
 * the client bundle.
 */
import { groupSessions } from './collab/collab-sessions';
import type { CollaborationGraph, GraphEdge, GraphNode } from './graph';
import type { Stream, Talent } from './types';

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
