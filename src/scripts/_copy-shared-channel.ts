/**
 * How `copy-local-to-prod.ts` copies the videos of the channel two talents share (#532).
 * The other videos' participants are only ever added to, but here an old local row would
 * bring back the wrong host, and leave both owners on a solo video.
 */
import { and, eq, inArray } from 'drizzle-orm';

import { isSharedChannelOwner, sharedVideoCredits } from '@/data/shared-channel';
import type { StreamUpsertTx } from '@/db/ingest-core';
import { streamParticipants, streams } from '@/db/schema';

type StreamRow = typeof streams.$inferSelect;
type ParticipantRow = typeof streamParticipants.$inferSelect;

export const isSharedChannelRow = ({ hostId }: Pick<StreamRow, 'hostId'>) =>
  isSharedChannelOwner(hostId);

/**
 * The row to write, with the host, kind and participants of the rule. Guests from both
 * databases stay. `drop` is the owner who must not be on it, if any.
 */
export function reconcileSharedCopy(
  row: StreamRow,
  sourceIds: readonly string[],
  targetIds: readonly string[],
): { row: StreamRow; participantIds: string[]; drop: string[] } {
  const participantIds = [...new Set([...targetIds, ...sourceIds])];
  const credits = sharedVideoCredits({ ...row, participantIds });
  if (!credits) return { row, participantIds, drop: [] };
  return {
    row: { ...row, hostId: credits.hostId, kind: credits.kind },
    participantIds: credits.participantIds,
    drop: participantIds.filter((id) => !credits.participantIds.includes(id)),
  };
}

/** Copy one video, inside the caller's transaction, so its credits never half change. */
export async function copySharedStream(
  tx: StreamUpsertTx,
  row: StreamRow,
  sourceParticipants: readonly ParticipantRow[],
): Promise<void> {
  // Lock the target's row before reading who is on it.
  await tx
    .select({ id: streams.id })
    .from(streams)
    .where(eq(streams.id, row.id))
    .for('no key update');
  const target = await tx
    .select()
    .from(streamParticipants)
    .where(eq(streamParticipants.streamId, row.id));
  const next = reconcileSharedCopy(
    row,
    sourceParticipants.map(({ talentId }) => talentId),
    target.map(({ talentId }) => talentId),
  );
  const { title, hostId, startedAt, durationMin, kind, tags, rawTags } = next.row;
  await tx.insert(streams).values(next.row).onConflictDoUpdate({
    target: streams.id,
    set: { title, hostId, startedAt, durationMin, kind, tags, rawTags },
  });
  if (next.drop.length > 0) {
    await tx
      .delete(streamParticipants)
      .where(
        and(
          eq(streamParticipants.streamId, row.id),
          inArray(streamParticipants.talentId, next.drop),
        ),
      );
  }
  await tx
    .insert(streamParticipants)
    .values(next.participantIds.map((talentId) => ({ streamId: row.id, talentId })))
    .onConflictDoNothing();
}
