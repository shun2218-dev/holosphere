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
import { japanYear } from '../japan-year';
import type { StreamKind } from '../types';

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

/** The running counts behind {@link CollabShare}: fold streams in one at a time (#490). */
export interface CollabShareAccumulator {
  byYear: Map<number, { streams: number; collabs: number }>;
  latest: string | null;
  latestMs: number;
}

export function createCollabShareAccumulator(): CollabShareAccumulator {
  return { byYear: new Map(), latest: null, latestMs: Number.NEGATIVE_INFINITY };
}

/** Fold one stream in. Streams with an unreadable `startedAt` are skipped. */
export function accumulateCollabShare(
  acc: CollabShareAccumulator,
  stream: { startedAt: string; kind: StreamKind },
): void {
  const ms = Date.parse(stream.startedAt);
  if (Number.isNaN(ms)) return;
  const year = japanYear(ms);
  const counts = acc.byYear.get(year) ?? { streams: 0, collabs: 0 };
  counts.streams += 1;
  if (stream.kind === 'collab') counts.collabs += 1;
  acc.byYear.set(year, counts);
  if (ms > acc.latestMs) {
    acc.latestMs = ms;
    acc.latest = stream.startedAt;
  }
}

export function finalizeCollabShare(acc: CollabShareAccumulator): CollabShare {
  const years = Array.from(acc.byYear, ([year, counts]) => ({
    year,
    ...counts,
    share: counts.collabs / counts.streams,
  })).sort((a, b) => a.year - b.year);
  return { years, latest: acc.latest };
}

/**
 * Count each year's streams and collabs. Takes only the two fields it reads, so a
 * whole `Stream` or a `StreamFacts` both fit. The nightly job folds the same way, one
 * stream at a time (`collab-snapshot.ts`).
 */
export function buildCollabShare(
  streams: readonly { startedAt: string; kind: StreamKind }[],
): CollabShare {
  const acc = createCollabShareAccumulator();
  for (const stream of streams) accumulateCollabShare(acc, stream);
  return finalizeCollabShare(acc);
}
