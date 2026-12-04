/**
 * The pair page's numbers and rows (#426, #430): sessions, videos, Shorts, by whose
 * channel and by year, and the sessions themselves. Apart from `talent-pair.ts`
 * because it counts with the collab-count rule, whose tag lists stay on the server;
 * `talent-pair.ts` is reached from client code through `talent-url.ts`.
 */
import { groupSessions, isCollabShort } from '../collab/collab-sessions';
import { japanYear as japanYearOf } from '../japan-year';
import {
  type PairData,
  type PairHost,
  type PairStreamFact,
  type PairSummary,
  type PairVideo,
  type PairYear,
  sessionHosts,
  sessionStart,
  type TalentPair,
} from './talent-pair';

/** What the page keeps of a video: no tags, which only the grouping needs. */
const toVideo = (fact: PairStreamFact): PairVideo => ({
  id: fact.id,
  title: fact.title,
  hostId: fact.hostId,
  startedAt: fact.startedAt,
  durationMin: fact.durationMin,
  views: fact.views ?? null,
});

/** Newest first, then by id; an unreadable start last. */
const newestFirst = (a: PairVideo, b: PairVideo) => {
  const at = Date.parse(a.startedAt);
  const bt = Date.parse(b.startedAt);
  if (Number.isNaN(at) || Number.isNaN(bt)) {
    return Number(Number.isNaN(at)) - Number(Number.isNaN(bt));
  }
  return bt - at || a.id.localeCompare(b.id);
};

/**
 * The pair's numbers, sessions and Shorts from its videos: what the database read
 * hands over, and what tests and stories use. Sessions come from `groupSessions`, the
 * function the talent page's count comes from, so the two numbers agree.
 */
export function buildPairData(facts: readonly PairStreamFact[], pair: TalentPair): PairData {
  const shortVideos = facts.filter(isCollabShort).map(toVideo);

  // Every video has both of them, so the two are the participants grouping compares.
  const people = [pair.first, pair.second];
  const grouped = groupSessions(facts.map((fact) => ({ ...fact, participantIds: people })));
  const sessions = grouped.map((session) => session.map(toVideo));

  // The period, like the years and the first collab, is the sessions': each from its
  // start (`sessionStart`), Shorts left out (#448).
  const byHost: Record<PairHost, number> = { first: 0, second: 0, others: 0 };
  const perYear = new Map<number, number>();
  let firstAt: string | null = null;
  let lastAt: string | null = null;
  let firstMs = Number.POSITIVE_INFINITY;
  let lastMs = Number.NEGATIVE_INFINITY;
  for (const session of sessions) {
    for (const host of sessionHosts(session, pair)) byHost[host] += 1;
    const start = sessionStart(session);
    const ms = Date.parse(start);
    if (Number.isNaN(ms)) continue;
    const year = japanYearOf(ms);
    perYear.set(year, (perYear.get(year) ?? 0) + 1);
    if (ms < firstMs) {
      firstMs = ms;
      firstAt = start;
    }
    if (ms > lastMs) {
      lastMs = ms;
      lastAt = start;
    }
  }
  const years: PairYear[] = [];
  const known = [...perYear.keys()];
  if (known.length > 0) {
    for (let year = Math.min(...known); year <= Math.max(...known); year += 1) {
      years.push({ year, count: perYear.get(year) ?? 0 });
    }
  }

  const summary: PairSummary = {
    total: sessions.length,
    videos: facts.length,
    shorts: shortVideos.length,
    byHost,
    years,
    firstAt,
    lastAt,
  };
  return { summary, sessions, shorts: shortVideos.sort(newestFirst) };
}
