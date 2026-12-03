/**
 * 「コラボの割合」 on the collab view (#418): for each year, the share of streams
 * that were collabs.
 *
 * **What counts as a collab.** A stream whose `kind` is `'collab'`: the same test
 * the Collab/Solo timeline that this replaces used, and the one
 * `buildCollaborationGraph` and the branch matrix use. Ingestion sets `collab`
 * exactly when a stream has two or more participants (`src/ingestion/candidate.ts`),
 * and the repair script keeps it that way, so this is "two or more people were on
 * it". Participant ids are not re-counted here, so the three never disagree.
 *
 * **Which year.** The year in Japan, like the other dates on the site (#309).
 *
 * Pure and deterministic. Streams with an unreadable `startedAt` are skipped.
 */
import type { StreamKind } from '../types';

/** Japan has no daylight saving time, so a fixed offset is exact. */
const JAPAN_OFFSET_MS = 9 * 60 * 60 * 1000;

export interface CollabShareYear {
  year: number;
  /** Streams started that year. Always at least 1. */
  streams: number;
  /** Of those, the collabs. */
  collabs: number;
  /** `collabs / streams`, 0–1. */
  share: number;
}

export interface CollabShare {
  /** Oldest first. Years with no streams are left out. */
  years: CollabShareYear[];
  /** The newest `startedAt`, as given; null with no streams. The last year runs to it. */
  latest: string | null;
}

/**
 * Count each year's streams and collabs. Takes only the two fields it reads, so a
 * whole `Stream` or a `StreamFacts` both fit.
 */
export function buildCollabShare(
  streams: readonly { startedAt: string; kind: StreamKind }[],
): CollabShare {
  const byYear = new Map<number, { streams: number; collabs: number }>();
  let latest: string | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;

  for (const stream of streams) {
    const ms = Date.parse(stream.startedAt);
    if (Number.isNaN(ms)) continue;
    const year = new Date(ms + JAPAN_OFFSET_MS).getUTCFullYear();
    const counts = byYear.get(year) ?? { streams: 0, collabs: 0 };
    counts.streams += 1;
    if (stream.kind === 'collab') counts.collabs += 1;
    byYear.set(year, counts);
    if (ms > latestMs) {
      latestMs = ms;
      latest = stream.startedAt;
    }
  }

  const years = Array.from(byYear, ([year, counts]) => ({
    year,
    ...counts,
    share: counts.collabs / counts.streams,
  })).sort((a, b) => a.year - b.year);

  return { years, latest };
}
