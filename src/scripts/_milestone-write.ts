/** How the nightly job saves one talent's milestones. */
import { and, eq, notInArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { isSharedChannelOwner } from '@/data/shared-channel';
import { type schema, talentMilestones } from '@/db/schema';

import { type Milestone, MOST_VIEWED_STREAM } from './_milestones';

/**
 * UPSERT a talent's milestones. For the two who share a channel, also delete the kinds they
 * no longer have, in the same transaction: Fuwawa's "10th Minecraft stream" goes when one of
 * the ten turns out to be Mococo's alone (#532), and an UPSERT would keep it forever. Anyone
 * else keeps theirs, because a milestone outlives the stream that reached it
 * (`talentMilestones` in `@/db/schema`).
 *
 * Call it only for a talent whose videos were just read. Nothing is deleted when no video
 * had a view count (no "most viewed" row): that is a read with something missing, not a
 * talent who lost a milestone.
 */
export async function replaceMilestones(
  db: Pick<NodePgDatabase<typeof schema>, 'transaction'>,
  talentId: string,
  milestones: readonly Milestone[],
): Promise<void> {
  if (milestones.length === 0) return;
  const kinds = milestones.map(({ kind }) => kind);
  await db.transaction(async (tx) => {
    if (isSharedChannelOwner(talentId) && kinds.includes(MOST_VIEWED_STREAM)) {
      await tx
        .delete(talentMilestones)
        .where(
          and(eq(talentMilestones.talentId, talentId), notInArray(talentMilestones.kind, kinds)),
        );
    }
    await tx
      .insert(talentMilestones)
      .values(milestones.map((milestone) => ({ talentId, ...milestone })))
      .onConflictDoUpdate({
        target: [talentMilestones.talentId, talentMilestones.kind],
        set: {
          label: sql`excluded.label`,
          streamId: sql`excluded.stream_id`,
          value: sql`excluded.value`,
          achievedAt: sql`excluded.achieved_at`,
          computedAt: sql`now()`,
        },
      });
  });
}
