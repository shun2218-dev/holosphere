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
 * **The window** is the {@link SUGGESTION_DAYS} days up to the data's frontier: the newest
 * stream of any kind, the date the page's 「動画は…まで取り込み済み」 note shows
 * (`CollabShare.latest`), or `now` if that is later than now ({@link suggestionWindowEnd}).
 * With videos imported every day that is today. Nothing after the frontier counts, in
 * the window or all time: a scheduled stream isn't a collab yet.
 *
 * **Not a ranking** (`docs/OOUI_MODEL.md` §6.1). The owner approved choosing the eight
 * by this count (2026-12-13), and the view sits behind an explicit view switch, but the
 * page shows them in roster order with no count or rank: the order here only decides who
 * is among the eight.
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
  /** In the {@link SUGGESTION_DAYS} days up to the frontier ({@link suggestionWindowEnd}). */
  recent: number;
  /** All time, up to the frontier. Only breaks ties. */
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
 * The newest readable `startedAt` of any stream, as `CollabShare.latest` folds it: the
 * date the page's note says videos are imported up to. Null with no streams.
 */
export function latestStreamStart(streams: readonly Pick<Stream, 'startedAt'>[]): string | null {
  let latest: string | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;
  for (const stream of streams) {
    const ms = Date.parse(stream.startedAt);
    if (ms > latestMs) {
      latestMs = ms;
      latest = stream.startedAt;
    }
  }
  return latest;
}

/**
 * The window's end: the data's frontier (`latest`, the newest stream of any kind), or
 * `now` when that is later (a scheduled stream) or there is no stream. The job passes
 * the frontier it folded (`CollabShareAccumulator.latest`), which sees every stream,
 * not only the collabs it keeps, so both paths end the window at the same moment.
 */
export function suggestionWindowEnd(latest: string | null, now: Date): Date {
  const ms = latest === null ? Number.NaN : Date.parse(latest);
  return ms < now.getTime() ? new Date(ms) : now;
}

/**
 * Every talent's collabs, keyed by id (one entry per talent): in the window ending at
 * `end` ({@link suggestionWindowEnd}), and all time up to `end`. Streams after `end`
 * (scheduled) or with an unreadable start count in neither.
 */
export function buildCollabActivity(
  talents: readonly Talent[],
  streams: readonly Stream[],
  end: Date,
): Record<string, CollabActivity> {
  const upToEnd = streams.filter((stream) => Date.parse(stream.startedAt) <= end.getTime());
  const total = buildCollaborationGraph(talents, upToEnd);
  const recent = buildCollaborationGraph(
    talents,
    upToEnd.filter((stream) => inSuggestionWindow(stream.startedAt, end)),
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
 * Who the suggestions are: people with a collab in the window, most first; a tie goes to
 * more collabs all time, then to the id, so it is the same on every path. At most
 * `limit`; fewer (or none) when fewer had one. This order only picks the eight: the page
 * shows them in roster order (§6.1).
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
