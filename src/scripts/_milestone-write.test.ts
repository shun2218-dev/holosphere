import { drizzle } from 'drizzle-orm/pg-proxy';
import { describe, expect, it } from 'vitest';

import { replaceMilestones } from './_milestone-write';
import { type Milestone, MOST_VIEWED_STREAM, NTH_GAME_STREAM } from './_milestones';

const milestone = (kind: string): Milestone =>
  ({ kind, label: kind, streamId: 'v', value: 1, achievedAt: null }) as Milestone;

/** The statements it sends, inside a transaction or not. */
async function statements(milestones: Milestone[], talentId = 'fuwawa-abyssgard') {
  const sent: { sql: string; params: unknown[] }[] = [];
  const db = drizzle(async (sql, params) => {
    sent.push({ sql, params });
    return { rows: [] };
  });
  let transactions = 0;
  const transaction = async (run: (tx: typeof db) => Promise<void>) => {
    transactions += 1;
    await run(db);
  };
  await replaceMilestones({ transaction } as never, talentId, milestones);
  return { sent, transactions };
}

describe('replaceMilestones', () => {
  it('deletes the kinds the talent no longer has, in the transaction of the upsert', async () => {
    const { sent, transactions } = await statements([milestone(MOST_VIEWED_STREAM)]);
    expect(transactions).toBe(1);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toEqual({
      sql: 'delete from "talent_milestones" where ("talent_milestones"."talent_id" = $1 and "talent_milestones"."kind" not in ($2))',
      params: ['fuwawa-abyssgard', MOST_VIEWED_STREAM],
    });
    expect(sent[1].sql).toMatch(/^insert into "talent_milestones" .* on conflict/);
  });

  it('deletes nothing after a read without view counts', async () => {
    const { sent } = await statements([milestone(NTH_GAME_STREAM)]);
    expect(sent.map(({ sql }) => sql.split(' ')[0])).toEqual(['insert']);
  });

  it("keeps every milestone of a talent who doesn't share a channel", async () => {
    const { sent } = await statements([milestone(MOST_VIEWED_STREAM)], 'pekora');
    expect(sent.map(({ sql }) => sql.split(' ')[0])).toEqual(['insert']);
  });

  it('does nothing at all after an empty read', async () => {
    expect(await statements([])).toEqual({ sent: [], transactions: 0 });
  });
});
