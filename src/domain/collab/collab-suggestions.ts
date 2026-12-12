/**
 * Who the collab view suggests before anyone is chosen (#491, design B-1): the people
 * with the most collabs in the last {@link SUGGESTION_DAYS} days, around an empty middle.
 *
 * A collab is counted the way every collab count on the site is (#426,
 * `collab-sessions.ts`): one event streamed from several channels is one, and Shorts
 * don't count. Each talent's count is the whole-roster graph's `sessionCount`
 * (`buildCollaborationGraph`), once over the window's streams and once over all of them.
 * The all-time count only breaks ties.
 *
 * **The window** is the {@link SUGGESTION_DAYS} days up to the newest collab video that
 * isn't after `now` ({@link suggestionWindowEnd}). With videos imported every day that
 * is today; when imports pause, it is the last 30 days of what was imported (the page
 * says up to when, `importedVideos`), not an empty ring.
 *
 * Built twice, the same way: by the nightly analytics job into `collab_suggestions`
 * (`collab-snapshot.ts`), and from the whole dataset when that row is missing, old or for
 * another roster (`getCollabSuggestions`). Server side only: the count reads the tag lists.
 */
import { buildCollaborationGraph } from '../graph-build';
import type { Stream, Talent } from '../types';

/** How far back the suggestions look. */
export const SUGGESTION_DAYS = 30;

/** How many the view suggests: the ego map's eight places. */
export const SUGGESTION_LIMIT = 8;

const DAY_MS = 24 * 60 * 60 * 1000;

/** One talent's collabs (sessions). */
export interface CollabActivity {
  /** In the {@link SUGGESTION_DAYS} days up to the newest collab ({@link suggestionWindowEnd}). */
  recent: number;
  /** All time. */
  total: number;
}

export interface CollabSuggestion extends CollabActivity {
  talentId: string;
}

/**
 * Whether a stream started in the window that ends at `end`: after `end` minus
 * {@link SUGGESTION_DAYS} days, and not after `end`.
 */
export function inSuggestionWindow(startedAt: string, end: Date): boolean {
  const start = Date.parse(startedAt);
  return start > end.getTime() - SUGGESTION_DAYS * DAY_MS && start <= end.getTime();
}

/**
 * The window's end: the start of the newest collab video (two or more people on the
 * roster on it) that isn't after `now`, or `now` when there is none. A scheduled stream
 * isn't a collab yet. Only collab videos, so the job (which keeps only streams with two
 * or more people) and the whole dataset give the same end.
 */
export function suggestionWindowEnd(
  talents: readonly Pick<Talent, 'id'>[],
  streams: readonly Stream[],
  now: Date,
): Date {
  const known = new Set(talents.map((talent) => talent.id));
  let newest = Number.NEGATIVE_INFINITY;
  for (const stream of streams) {
    if (stream.kind !== 'collab') continue;
    const start = Date.parse(stream.startedAt);
    if (!(start <= now.getTime()) || start <= newest) continue;
    const people = new Set(stream.participantIds.filter((id) => known.has(id)));
    if (people.size >= 2) newest = start;
  }
  return Number.isFinite(newest) ? new Date(newest) : now;
}

/** Every talent's collabs, recent and all time, keyed by id: one entry per talent. */
export function buildCollabActivity(
  talents: readonly Talent[],
  streams: readonly Stream[],
  now: Date,
): Record<string, CollabActivity> {
  const end = suggestionWindowEnd(talents, streams, now);
  const total = buildCollaborationGraph(talents, streams);
  const recent = buildCollaborationGraph(
    talents,
    streams.filter((stream) => inSuggestionWindow(stream.startedAt, end)),
  );
  const recentOf = new Map(recent.nodes.map((node) => [node.id, node.sessionCount]));
  return Object.fromEntries(
    total.nodes.map((node) => [
      node.id,
      { recent: recentOf.get(node.id) ?? 0, total: node.sessionCount },
    ]),
  );
}

/**
 * The suggestions: people with a collab in the window, most first; a tie goes to more
 * collabs all time, then to the id, so it is the same on every path. At most `limit`;
 * fewer (or none) when fewer had one.
 */
export function rankCollabSuggestions(
  activity: Readonly<Record<string, CollabActivity>>,
  limit: number = SUGGESTION_LIMIT,
): CollabSuggestion[] {
  return Object.entries(activity)
    .filter(([, counts]) => counts.recent > 0)
    .map(([talentId, counts]) => ({ talentId, recent: counts.recent, total: counts.total }))
    .sort(
      (a, b) =>
        b.recent - a.recent ||
        b.total - a.total ||
        (a.talentId < b.talentId ? -1 : a.talentId > b.talentId ? 1 : 0),
    )
    .slice(0, Math.max(0, limit));
}
