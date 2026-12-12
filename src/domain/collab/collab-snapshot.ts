/**
 * The collab view's numbers, prebuilt by the nightly analytics job (#490).
 *
 * The collab view used to build the whole-roster graph, the share of collabs and the
 * chosen talent's partners from every stream (~97k) on each request. On Vercel the
 * cached whole-dataset read is effectively never reused, so each visit read the whole
 * table again (5–7 seconds). The job now folds every stream it scans into these three
 * `analytics_snapshots` rows, and the page reads only them.
 *
 * **Same numbers.** Nothing is counted here: the job keeps the streams that can matter
 * (two or more people on them) and runs the page's own builders on them
 * (`buildCollaborationGraph`, `buildTalentProfile`), and the share and the two
 * appearance counts are plain folds. The rows hold ids and counts only. Names, colours
 * and branches come from the roster when the page reads them, in the reader's locale,
 * and the partners are put in order then, because the order breaks ties by the
 * localized name. `collab-snapshot.test.ts` checks the result against the live builders.
 *
 * **When the page uses them.** Only when the payload's `version` is
 * {@link COLLAB_SNAPSHOT_VERSION} and it was built for exactly today's roster. Otherwise
 * (right after a deploy, before the next nightly run, or after a talent joins) the
 * readers return null and the page builds from the whole dataset as before.
 */
import type { CollaborationGraph as Graph, GraphEdge } from '../graph';
import { buildCollaborationGraph } from '../graph-build';
import { buildTalentProfile, type Collaborator } from '../talent/talent-profile';
import type { GenerationId, StreamFacts, Talent } from '../types';
import {
  accumulateCollabShare,
  type CollabShare,
  type CollabShareAccumulator,
  createCollabShareAccumulator,
  finalizeCollabShare,
} from './collab-share';

/** Raise when a payload's shape changes: rows of another version are not read. */
export const COLLAB_SNAPSHOT_VERSION = 1;

/** `analytics_snapshots.key` of the whole-roster graph's counts. */
export const COLLAB_GRAPH_KEY = 'collab_graph';
/** `analytics_snapshots.key` of each year's share of collabs. */
export const COLLAB_SHARE_KEY = 'collab_share';
/** `analytics_snapshots.key` of every talent's partners and appearance counts. */
export const COLLAB_EGOS_KEY = 'collab_egos';

/**
 * The three keys. Only the collab view reads them, so the dashboards' whole-table read
 * leaves them out, and copying a local database to production skips them: they describe
 * the database they were built from, and production's job rebuilds its own.
 */
export const COLLAB_SNAPSHOT_KEYS: readonly string[] = [
  COLLAB_GRAPH_KEY,
  COLLAB_SHARE_KEY,
  COLLAB_EGOS_KEY,
];

/** A graph node without what the roster supplies (label, colour, generation). */
export interface CollabGraphNodeCounts {
  id: string;
  degree: number;
  sessionCount: number;
}

export interface CollabGraphPayload {
  metric: 'collab_graph';
  version: typeof COLLAB_SNAPSHOT_VERSION;
  /** One per talent on the roster the job read, in no particular order. */
  nodes: CollabGraphNodeCounts[];
  edges: GraphEdge[];
}

export interface CollabSharePayload {
  metric: 'collab_share';
  version: typeof COLLAB_SNAPSHOT_VERSION;
  share: CollabShare;
}

export interface CollabEgoCounts {
  hostedStreamCount: number;
  guestAppearanceCount: number;
  /**
   * Sessions together, by partner id: everyone with one, not cut to the map's eight (the
   * `from` count can be anyone's). Only the sessions, because that is all the map shows;
   * the names, colours and order come from the roster when the page reads it.
   */
  partners: Record<string, number>;
}

export interface CollabEgosPayload {
  metric: 'collab_egos';
  version: typeof COLLAB_SNAPSHOT_VERSION;
  /** Keyed by talent id: one per talent on the roster the job read. */
  talents: Record<string, CollabEgoCounts>;
}

/** A partner as the collab view's map uses one: a {@link Collaborator}'s id, name, colour and sessions. */
export type CollabEgoPartner = Pick<Collaborator, 'talentId' | 'name' | 'color' | 'sessions'>;

/** What the collab view's map shows of one talent (as `getCollabEgo` returns it). */
export interface CollabEgoData {
  /** Every partner, most sessions first, with names for the locale. Not cut to the map's eight. */
  collaborators: CollabEgoPartner[];
  guestAppearanceCount: number;
  hostedStreamCount: number;
}

/**
 * The map's order: most sessions first, then the name (`buildTalentProfile`'s), then the
 * id, so two partners with the same count and the same name always come in one order,
 * whichever path built them (the stored partners have no order of their own).
 */
function byMapOrder(a: CollabEgoPartner, b: CollabEgoPartner): number {
  return (
    b.sessions - a.sessions ||
    a.name.localeCompare(b.name) ||
    (a.talentId < b.talentId ? -1 : a.talentId > b.talentId ? 1 : 0)
  );
}

/** The map's fields of a profile's partners and counts: what the live path returns. */
export function egoFromProfile(profile: {
  collaborators: readonly Collaborator[];
  guestAppearanceCount: number;
  hostedStreamCount: number;
}): CollabEgoData {
  return {
    collaborators: profile.collaborators
      .map(({ talentId, name, color, sessions }) => ({ talentId, name, color, sessions }))
      .sort(byMapOrder),
    guestAppearanceCount: profile.guestAppearanceCount,
    hostedStreamCount: profile.hostedStreamCount,
  };
}

// ---------------------------------------------------------------------------
// Building (the nightly job)
// ---------------------------------------------------------------------------

/** The roster fields the builders need; names and colours aren't stored. */
export interface CollabRosterMember {
  id: string;
  generation: GenerationId;
}

export interface CollabSnapshotAccumulator {
  share: CollabShareAccumulator;
  hosted: Map<string, number>;
  guest: Map<string, number>;
  /** Streams with two or more people: the only ones a graph edge or a partner comes from. */
  shared: StreamFacts[];
}

export function createCollabSnapshotAccumulator(): CollabSnapshotAccumulator {
  return {
    share: createCollabShareAccumulator(),
    hosted: new Map(),
    guest: new Map(),
    shared: [],
  };
}

const bump = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) ?? 0) + 1);

/**
 * Fold one stream in. Participant ids are de-duplicated and sorted the way the page's
 * read does (`toStreamFacts`), so the kept streams are the ones the page would see.
 */
export function accumulateCollabSnapshot(
  acc: CollabSnapshotAccumulator,
  stream: StreamFacts,
): void {
  accumulateCollabShare(acc.share, stream);

  const participantIds = Array.from(new Set(stream.participantIds)).sort((a, b) =>
    a.localeCompare(b),
  );
  // `buildTalentProfile`: hosted when the host; a guest appearance when on it, not hosting.
  bump(acc.hosted, stream.hostId);
  for (const id of participantIds) if (id !== stream.hostId) bump(acc.guest, id);

  if (participantIds.length < 2) return; // nobody to share it with
  acc.shared.push({
    id: stream.id,
    title: stream.title,
    hostId: stream.hostId,
    startedAt: stream.startedAt,
    durationMin: stream.durationMin,
    kind: stream.kind,
    participantIds,
    tags: stream.tags,
  });
}

/** Builders want whole talents; only the id and generation are read for what is stored. */
function stubTalents(roster: readonly CollabRosterMember[]): Talent[] {
  return roster.map((member) => ({
    id: member.id,
    name: member.id,
    generation: member.generation,
    debutDate: '',
    birthday: null,
    color: '',
  }));
}

export interface CollabSnapshots {
  graph: CollabGraphPayload;
  share: CollabSharePayload;
  egos: CollabEgosPayload;
}

/** Run the page's builders on the kept streams, and keep only ids and counts. */
export function finalizeCollabSnapshot(
  acc: CollabSnapshotAccumulator,
  roster: readonly CollabRosterMember[],
): CollabSnapshots {
  const talents = stubTalents(roster);
  const graph = buildCollaborationGraph(talents, acc.shared);

  // Each talent's streams, so a profile walks only theirs (it skips the rest anyway).
  const streamsOf = new Map<string, StreamFacts[]>();
  for (const stream of acc.shared) {
    for (const id of stream.participantIds) {
      const list = streamsOf.get(id);
      if (list) list.push(stream);
      else streamsOf.set(id, [stream]);
    }
  }
  const egos: Record<string, CollabEgoCounts> = {};
  for (const talent of talents) {
    const profile = buildTalentProfile(talent, talents, streamsOf.get(talent.id) ?? [], {
      collaboratorsLimit: Number.POSITIVE_INFINITY,
      topGamesLimit: 0,
    });
    egos[talent.id] = {
      hostedStreamCount: acc.hosted.get(talent.id) ?? 0,
      guestAppearanceCount: acc.guest.get(talent.id) ?? 0,
      partners: Object.fromEntries(
        profile.collaborators.map(({ talentId, sessions }) => [talentId, sessions]),
      ),
    };
  }

  return {
    graph: {
      metric: 'collab_graph',
      version: COLLAB_SNAPSHOT_VERSION,
      nodes: graph.nodes.map(({ id, degree, sessionCount }) => ({ id, degree, sessionCount })),
      edges: graph.edges,
    },
    share: {
      metric: 'collab_share',
      version: COLLAB_SNAPSHOT_VERSION,
      share: finalizeCollabShare(acc.share),
    },
    egos: { metric: 'collab_egos', version: COLLAB_SNAPSHOT_VERSION, talents: egos },
  };
}

// ---------------------------------------------------------------------------
// Reading (the page)
// ---------------------------------------------------------------------------

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The payload when it is this version's `metric` and has the expected shape, else null
 * (absent, older, not ours, or damaged), so the page builds from the whole dataset
 * instead of failing. The check is light: the containers, not every count.
 */
function current<T>(
  payload: unknown,
  metric: string,
  shape: (payload: Record<string, unknown>) => boolean,
): T | null {
  if (!isRecord(payload)) return null;
  if (payload.metric !== metric || payload.version !== COLLAB_SNAPSHOT_VERSION) return null;
  return shape(payload) ? (payload as T) : null;
}

export const parseCollabGraphPayload = (payload: unknown) =>
  current<CollabGraphPayload>(
    payload,
    'collab_graph',
    (p) => Array.isArray(p.nodes) && Array.isArray(p.edges),
  );
export const parseCollabSharePayload = (payload: unknown) =>
  current<CollabSharePayload>(
    payload,
    'collab_share',
    (p) => isRecord(p.share) && Array.isArray(p.share.years),
  );
export const parseCollabEgosPayload = (payload: unknown) =>
  current<CollabEgosPayload>(
    payload,
    'collab_egos',
    (p) =>
      isRecord(p.talents) &&
      Object.values(p.talents).every(
        (ego) =>
          isRecord(ego) &&
          typeof ego.hostedStreamCount === 'number' &&
          typeof ego.guestAppearanceCount === 'number' &&
          isRecord(ego.partners),
      ),
  );

function sameIds(ids: readonly string[], talents: readonly Talent[]): boolean {
  if (ids.length !== talents.length) return false;
  const known = new Set(ids);
  return talents.every((talent) => known.has(talent.id));
}

/**
 * The whole-roster graph for these (localized) talents, as `buildCollaborationGraph`
 * gives it. Null when the snapshot was built for another roster.
 */
export function graphFromSnapshot(
  payload: CollabGraphPayload,
  talents: readonly Talent[],
): Graph | null {
  if (
    !sameIds(
      payload.nodes.map((node) => node.id),
      talents,
    )
  )
    return null;
  const counts = new Map(payload.nodes.map((node) => [node.id, node]));
  return {
    nodes: talents.map((talent) => ({
      id: talent.id,
      label: talent.name,
      generation: talent.generation,
      color: talent.color,
      degree: counts.get(talent.id)?.degree ?? 0,
      sessionCount: counts.get(talent.id)?.sessionCount ?? 0,
    })),
    edges: payload.edges,
  };
}

/**
 * One talent's partners and counts, as `buildTalentProfile` gives them for these
 * (localized) talents ({@link egoFromProfile}): names and colours from the roster, and
 * the map's order ({@link byMapOrder}). Null when the snapshot was built for
 * another roster or doesn't know the talent.
 */
export function egoFromSnapshot(
  payload: CollabEgosPayload,
  talentId: string,
  talents: readonly Talent[],
): CollabEgoData | null {
  if (!sameIds(Object.keys(payload.talents), talents)) return null;
  const counts = payload.talents[talentId];
  if (!counts) return null;
  const byId = new Map(talents.map((talent) => [talent.id, talent]));
  const collaborators = Object.entries(counts.partners)
    .map(([id, sessions]): CollabEgoPartner => {
      const other = byId.get(id);
      return {
        talentId: id,
        name: other?.name ?? id,
        color: other?.color ?? '#94a3b8',
        sessions,
      };
    })
    .sort(byMapOrder);
  return {
    collaborators,
    guestAppearanceCount: counts.guestAppearanceCount,
    hostedStreamCount: counts.hostedStreamCount,
  };
}
