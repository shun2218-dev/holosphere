/**
 * The collab view's numbers, prebuilt by the nightly analytics job (#490).
 *
 * The collab view used to build its numbers from every stream (~97k) on each request.
 * On Vercel the cached whole-dataset read is effectively never reused, so each visit read
 * the whole table again (5–7 seconds). The job now folds every stream it scans into these
 * three `analytics_snapshots` rows, and the page reads only them: who to suggest before
 * anyone is chosen (#491), the share of collabs, and the chosen talent's partners.
 *
 * **Same numbers.** Nothing is counted here: the job keeps the streams that can matter
 * (two or more people on them) and runs the page's own builders on them
 * (`buildCollabActivity`, `buildTalentProfile`), and the share and the two
 * appearance counts are plain folds. The rows hold ids and counts only. Names, colours
 * and branches come from the roster when the page reads them, in the reader's locale,
 * and the partners are put in order then, because the order breaks ties by the
 * localized name. `collab-snapshot.test.ts` checks the result against the live builders.
 *
 * **When the page uses them.** Only when the payload's `version` is
 * {@link COLLAB_SNAPSHOT_VERSION} and it was built for exactly today's roster. Otherwise
 * (right after a deploy, before the next nightly run, or after a talent joins) the
 * readers return null and the page builds from the whole dataset as before. There is no
 * age cut-off: like the partners and the share, the suggestions are as of the last run,
 * and their window ends at that run's data frontier (the date the page's 「取り込み済み」
 * note shows, which comes from the same run), so a row from a stopped job is old but
 * never claims old collabs as recent.
 */
import { channelPartnerOf, videoOwnerIds } from '@/data/shared-channel';
import { buildTalentProfile, type Collaborator } from '../talent/talent-profile';
import type { GenerationId, StreamFacts, Talent } from '../types';
import {
  accumulateCollabShare,
  type CollabShare,
  type CollabShareAccumulator,
  createCollabShareAccumulator,
  finalizeCollabShare,
} from './collab-share';
import {
  buildCollabActivity,
  type CollabActivity,
  type CollabSuggestion,
  rankCollabSuggestions,
  suggestionWindowEnd,
} from './collab-suggestions';

/** Raise when a payload's shape changes: rows of another version are not read. */
export const COLLAB_SNAPSHOT_VERSION = 1;

/** `analytics_snapshots.key` of every talent's collabs, recent and all time (#491). */
export const COLLAB_SUGGESTIONS_KEY = 'collab_suggestions';
/**
 * `analytics_snapshots.key` of the whole-roster graph, which the view no longer shows
 * (#491). Nothing writes or reads it; it stays in {@link COLLAB_SNAPSHOT_KEYS} so a row
 * left from before is still kept out of the dashboards' read and the copy to production.
 */
export const COLLAB_GRAPH_KEY = 'collab_graph';
/** `analytics_snapshots.key` of each year's share of collabs. */
export const COLLAB_SHARE_KEY = 'collab_share';
/** `analytics_snapshots.key` of every talent's partners and appearance counts. */
export const COLLAB_EGOS_KEY = 'collab_egos';

/**
 * The keys. Only the collab view reads them, so the dashboards' whole-table read
 * leaves them out, and copying a local database to production skips them: they describe
 * the database they were built from, and production's job rebuilds its own.
 */
export const COLLAB_SNAPSHOT_KEYS: readonly string[] = [
  COLLAB_SUGGESTIONS_KEY,
  COLLAB_SHARE_KEY,
  COLLAB_EGOS_KEY,
  COLLAB_GRAPH_KEY,
];

export interface CollabSuggestionsPayload {
  metric: 'collab_suggestions';
  version: typeof COLLAB_SNAPSHOT_VERSION;
  /** Where the 30 days end (ISO): the data's frontier when the job ran (`suggestionWindowEnd`). */
  windowEnd: string;
  /** Keyed by talent id: one per talent on the roster the job read. */
  talents: Record<string, CollabActivity>;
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
  // `buildTalentProfile`: hosted when it is their own; a guest appearance when only on it.
  const owners = videoOwnerIds(stream);
  for (const id of owners) bump(acc.hosted, id);
  for (const id of participantIds) if (!owners.includes(id)) bump(acc.guest, id);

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
  suggestions: CollabSuggestionsPayload;
  share: CollabSharePayload;
  egos: CollabEgosPayload;
}

/**
 * Run the page's builders on the kept streams, and keep only ids and counts. `now` is when
 * the job runs: the suggestions' window ends at the newest stream folded, or at `now` if
 * that is later.
 */
export function finalizeCollabSnapshot(
  acc: CollabSnapshotAccumulator,
  roster: readonly CollabRosterMember[],
  now: Date,
): CollabSnapshots {
  const talents = stubTalents(roster);
  const windowEnd = suggestionWindowEnd(acc.share.latest, now);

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
    suggestions: {
      metric: 'collab_suggestions',
      version: COLLAB_SNAPSHOT_VERSION,
      windowEnd: windowEnd.toISOString(),
      talents: buildCollabActivity(talents, acc.shared, windowEnd),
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

export const parseCollabSuggestionsPayload = (payload: unknown) =>
  current<CollabSuggestionsPayload>(
    payload,
    'collab_suggestions',
    (p) =>
      typeof p.windowEnd === 'string' &&
      !Number.isNaN(Date.parse(p.windowEnd)) &&
      isRecord(p.talents) &&
      Object.values(p.talents).every(
        (counts) =>
          isRecord(counts) && typeof counts.recent === 'number' && typeof counts.total === 'number',
      ),
  );
export const parseCollabSharePayload = (payload: unknown) =>
  current<CollabSharePayload>(
    payload,
    'collab_share',
    // `latest` becomes the page's 「取り込み済み」 date: an unreadable one would throw there.
    (p) =>
      isRecord(p.share) &&
      Array.isArray(p.share.years) &&
      (p.share.latest === null ||
        (typeof p.share.latest === 'string' && !Number.isNaN(Date.parse(p.share.latest)))),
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

function sameIds(ids: readonly string[], talents: readonly Pick<Talent, 'id'>[]): boolean {
  if (ids.length !== talents.length) return false;
  const known = new Set(ids);
  return talents.every((talent) => known.has(talent.id));
}

/**
 * Who to suggest, as `rankCollabSuggestions(buildCollabActivity(…))` gives it for these
 * talents. Null when the snapshot was built for another roster.
 */
export function suggestionsFromSnapshot(
  payload: CollabSuggestionsPayload,
  talents: readonly Pick<Talent, 'id'>[],
): CollabSuggestion[] | null {
  if (!sameIds(Object.keys(payload.talents), talents)) return null;
  return rankCollabSuggestions(payload.talents);
}

/**
 * One talent's partners and counts, as `buildTalentProfile` gives them for these
 * (localized) talents ({@link egoFromProfile}): names and colours from the roster, and
 * the map's order ({@link byMapOrder}). Null when the snapshot was built for
 * another roster or doesn't know the talent.
 *
 * The other talent on a shared channel is left out here too (#541): a row stored before
 * that has them, and it is read until the next nightly run.
 */
export function egoFromSnapshot(
  payload: CollabEgosPayload,
  talentId: string,
  talents: readonly Talent[],
): CollabEgoData | null {
  if (!sameIds(Object.keys(payload.talents), talents)) return null;
  if (!Object.hasOwn(payload.talents, talentId)) return null;
  const counts = payload.talents[talentId];
  const byId = new Map(talents.map((talent) => [talent.id, talent]));
  const channelPartner = channelPartnerOf(talentId);
  const collaborators = Object.entries(counts.partners)
    .filter(([id]) => id !== channelPartner)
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
