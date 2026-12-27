/**
 * Pure planning for `repair-shared-channel.ts`: compare each saved video of the shared
 * channel with the rule ingestion uses (`@/data/shared-channel`).
 */
import { sharedVideoCredits } from '@/data/shared-channel';
import type { StreamKind } from '@/domain/types';

export interface SharedChannelRow {
  id: string;
  title: string;
  hostId: string;
  kind: StreamKind;
  participantIds: string[];
}

interface Credits {
  hostId: string;
  kind: StreamKind;
  participantIds: string[];
}

/** One change, with everything needed to undo it. */
export interface SharedChannelRepair {
  streamId: string;
  title: string;
  before: Credits;
  after: Credits;
  added: string[];
  removed: string[];
}

export function planSharedChannelRepairs(rows: readonly SharedChannelRow[]): SharedChannelRepair[] {
  return rows.flatMap((row) => {
    const after = sharedVideoCredits(row);
    if (!after) return [];
    const added = after.participantIds.filter((id) => !row.participantIds.includes(id));
    const removed = row.participantIds.filter((id) => !after.participantIds.includes(id));
    const unchanged =
      added.length === 0 &&
      removed.length === 0 &&
      after.hostId === row.hostId &&
      after.kind === row.kind;
    if (unchanged) return [];
    const { hostId, kind, participantIds } = row;
    return [
      {
        streamId: row.id,
        title: row.title,
        before: { hostId, kind, participantIds },
        after,
        added,
        removed,
      },
    ];
  });
}

/** The changes grouped by what happens to the video, for the list the owner reads. */
export function summarizeRepairs(repairs: readonly SharedChannelRepair[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { before, after, added, removed } of repairs) {
    const parts = [
      ...(before.hostId === after.hostId ? [] : [`host ${before.hostId} → ${after.hostId}`]),
      ...added.map((id) => `+${id}`),
      ...removed.map((id) => `-${id}`),
      ...(before.kind === after.kind ? [] : [`${before.kind} → ${after.kind}`]),
    ];
    const key = parts.join(', ');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
