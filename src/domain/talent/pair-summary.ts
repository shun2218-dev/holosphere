/**
 * The pair page's numbers (#426): sessions, videos, Shorts, by whose channel and by
 * year. Apart from `talent-pair.ts` because it counts with the collab-count rule,
 * whose tag lists stay on the server; `talent-pair.ts` is reached from client code
 * through `talent-url.ts`.
 */
import { groupSessions, isCollabShort } from '../collab/collab-sessions';
import { japanYear as japanYearOf } from '../japan-year';
import {
  type PairHost,
  type PairStreamFact,
  type PairSummary,
  type PairYear,
  pairHostOf,
  type TalentPair,
} from './talent-pair';

/**
 * The numbers above the list (sessions, videos, Shorts, by whose channel, by year) from
 * the pair's videos: what the database read hands over, and what tests and stories use.
 */
export function buildPairSummary(facts: readonly PairStreamFact[], pair: TalentPair): PairSummary {
  const byHost: Record<PairHost, number> = { first: 0, second: 0, others: 0 };
  let shorts = 0;
  let firstAt: string | null = null;
  let lastAt: string | null = null;
  let firstMs = Number.POSITIVE_INFINITY;
  let lastMs = Number.NEGATIVE_INFINITY;
  for (const fact of facts) {
    byHost[pairHostOf(fact.hostId, pair)] += 1;
    if (isCollabShort(fact)) shorts += 1;
    const ms = Date.parse(fact.startedAt);
    if (Number.isNaN(ms)) continue;
    if (ms < firstMs) {
      firstMs = ms;
      firstAt = fact.startedAt;
    }
    if (ms > lastMs) {
      lastMs = ms;
      lastAt = fact.startedAt;
    }
  }

  // Every video has both of them, so the two are the participants grouping compares.
  const people = [pair.first, pair.second];
  const sessions = groupSessions(facts.map((fact) => ({ ...fact, participantIds: people })));
  const perYear = new Map<number, number>();
  for (const session of sessions) {
    const year = japanYearOf(Date.parse(session[0].startedAt));
    if (!Number.isNaN(year)) perYear.set(year, (perYear.get(year) ?? 0) + 1);
  }
  const years: PairYear[] = [];
  const known = [...perYear.keys()];
  if (known.length > 0) {
    for (let year = Math.min(...known); year <= Math.max(...known); year += 1) {
      years.push({ year, count: perYear.get(year) ?? 0 });
    }
  }

  return {
    total: sessions.length,
    videos: facts.length,
    shorts,
    byHost,
    years,
    firstAt,
    lastAt,
  };
}
