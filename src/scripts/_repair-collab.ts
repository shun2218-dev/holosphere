/**
 * Pure planning logic for the collab-data repair (`repair-collab.ts`).
 *
 * Reuses the deterministic decollab filter (`@/ingestion/_decollab`) — the same
 * code the ingestion path now applies going forward — to decide, for each
 * existing `collab` stream, which participants are phantom source-artist credits
 * that should be removed. Kept pure (no DB, no I/O) so it is unit-testable and so
 * the runner stays a thin transactional shell.
 */
import { isSharedChannelOwner, sharedVideoCredits } from '@/data/shared-channel';
import { stripPhantomParticipants, type TalentNameLookup } from '@/ingestion/_decollab';

/** One existing `collab` stream with its full participant set (host included). */
export interface CollabRow {
  id: string;
  title: string;
  hostId: string;
  participantIds: string[];
}

/** A planned, reversible repair: the phantom edges to drop and the resulting kind. */
export interface CollabRepair {
  streamId: string;
  title: string;
  hostId: string;
  /** Phantom participant ids to delete from `stream_participants`. */
  removed: string[];
  /** Remaining participants after the strip (host always retained). */
  remaining: string[];
  afterKind: 'solo' | 'collab';
}

/**
 * Compute the repairs for a batch of `collab` rows. A row is included only when
 * the decollab filter actually strips ≥1 participant; everything else is left
 * untouched (under-repair by design). When the strip leaves only the host the
 * stream becomes `solo`; when ≥2 remain it stays `collab` minus the phantom edge.
 *
 * `rosterNames` is the whole roster's name pool, used for the adjacency check so
 * a performer credited beside a non-participant roster member is still kept.
 */
export function planCollabRepairs(
  rows: CollabRow[],
  names: TalentNameLookup,
  rosterNames?: readonly string[],
): CollabRepair[] {
  const repairs: CollabRepair[] = [];

  for (const row of rows) {
    const stripped = stripPhantomParticipants(
      row.title,
      row.hostId,
      row.participantIds,
      names,
      rosterNames,
    );
    // The other owner of a shared channel is on its videos by rule, not by the title, so
    // never strip them (#532). This only puts back what the filter removed.
    const owners = sharedVideoCredits(row)?.participantIds ?? [];
    const remaining = row.participantIds.filter(
      (id) => stripped.includes(id) || (owners.includes(id) && isSharedChannelOwner(id)),
    );
    if (remaining.length === row.participantIds.length) continue; // nothing stripped

    const keptSet = new Set(remaining);
    const removed = row.participantIds.filter((id) => !keptSet.has(id));

    repairs.push({
      streamId: row.id,
      title: row.title,
      hostId: row.hostId,
      removed,
      remaining,
      afterKind: remaining.length > 1 ? 'collab' : 'solo',
    });
  }

  return repairs;
}
