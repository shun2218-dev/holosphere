import { describe, expect, it } from 'vitest';

import {
  findNearMisses,
  parseRecord,
  planDifferences,
  planRevert,
  planSharedChannelRepairs,
  type SharedChannelRow,
  summarizeRepairs,
} from './_repair-shared-channel';

const FUWAWA = 'fuwawa-abyssgard';
const MOCOCO = 'mococo-abyssgard';

const row = (id: string, title: string, participantIds: string[]): SharedChannelRow => ({
  id,
  title,
  hostId: FUWAWA,
  kind: participantIds.length > 1 ? 'collab' : 'solo',
  participantIds,
});

const ROWS: SharedChannelRow[] = [
  row('joint-ok', 'good morning【FUWAMOCO】', [FUWAWA, MOCOCO]),
  row('joint-missing', 'karaoke with bijou【FUWAMOCO】', [FUWAWA, 'koseki-bijou']),
  row('fuwawa-solo', 'game【FUWAWA SOLO】', [FUWAWA, MOCOCO]),
  row('mococo-solo', 'game【MOCOCO SOLO】', [FUWAWA, MOCOCO]),
  row('pov', 'recollection【MOCOCO POV】', [FUWAWA]),
];

describe('planSharedChannelRepairs', () => {
  const repairs = planSharedChannelRepairs(ROWS);

  it('changes only the videos that differ from the rule', () => {
    expect(repairs.map(({ streamId, added, removed }) => [streamId, added, removed])).toEqual([
      ['joint-missing', [MOCOCO], []],
      ['fuwawa-solo', [], [MOCOCO]],
      ['mococo-solo', [], [FUWAWA]],
      ['pov', [MOCOCO], []],
    ]);
  });

  it('keeps the values before the change, so it can be undone', () => {
    expect(repairs[2]).toMatchObject({
      before: { hostId: FUWAWA, kind: 'collab', participantIds: [FUWAWA, MOCOCO] },
      after: { hostId: MOCOCO, kind: 'solo', participantIds: [MOCOCO] },
    });
  });

  it('finds nothing to change the second time', () => {
    const changed = new Map(repairs.map((repair) => [repair.streamId, repair.after]));
    expect(planSharedChannelRepairs(ROWS.map((r) => ({ ...r, ...changed.get(r.id) })))).toEqual([]);
  });

  it('leaves the videos of other channels alone', () => {
    const guest = { ...row('x', '【MOCOCO SOLO】', ['kobo', MOCOCO, FUWAWA]), hostId: 'kobo' };
    expect(planSharedChannelRepairs([guest])).toEqual([]);
  });

  it('counts the changes by kind', () => {
    expect([...summarizeRepairs(repairs)]).toEqual([
      [`+${MOCOCO}`, 1],
      [`-${MOCOCO}, collab → solo`, 1],
      [`host ${FUWAWA} → ${MOCOCO}, -${FUWAWA}, collab → solo`, 1],
      [`+${MOCOCO}, solo → collab`, 1],
    ]);
  });
});

const applied = (rows: SharedChannelRow[]): SharedChannelRow[] => {
  const after = new Map(planSharedChannelRepairs(rows).map((r) => [r.streamId, r.after]));
  return rows.map((r) => ({ ...r, ...after.get(r.id) }));
};

describe('planDifferences', () => {
  const plan = planSharedChannelRepairs(ROWS);

  it('agrees with the same plan, whatever order the rows and participants are in', () => {
    const shuffled = [...ROWS]
      .reverse()
      .map((r) => ({ ...r, participantIds: [...r.participantIds].reverse() }));
    expect(planDifferences(plan, planSharedChannelRepairs(shuffled))).toEqual([]);
  });

  it('names a video that is new, gone, or changes in another way', () => {
    expect(planDifferences(plan, plan.slice(1))).toEqual(['joint-missing']);
    expect(planDifferences(plan.slice(1), plan)).toEqual(['joint-missing']);
    const withGuest = ROWS.map((r) =>
      r.id === 'pov' ? { ...r, kind: 'collab' as const, participantIds: [FUWAWA, 'kobo'] } : r,
    );
    expect(planDifferences(plan, planSharedChannelRepairs(withGuest))).toEqual(['pov']);
    const retitled = ROWS.map((r) => (r.id === 'pov' ? { ...r, title: 'new' } : r));
    expect(planDifferences(plan, planSharedChannelRepairs(retitled))).toEqual(['pov']);
  });
});

describe('planRevert', () => {
  const plan = planSharedChannelRepairs(ROWS);

  it('puts back every value of the videos still as the repair left them', () => {
    const { reverts, skipped } = planRevert(plan, applied(ROWS));
    expect(skipped).toEqual([]);
    expect(reverts.map(({ streamId, after }) => [streamId, after])).toEqual(
      plan.map(({ streamId, before }) => [streamId, before]),
    );
    expect(reverts[2]).toMatchObject({ added: [FUWAWA], removed: [] });
  });

  it('leaves alone a video changed or deleted since, and one already put back', () => {
    const now = applied(ROWS).filter(({ id }) => id !== 'pov');
    now[1] = { ...now[1], participantIds: [...now[1].participantIds, 'kobo'] };
    now[2] = ROWS[2];
    const { reverts, skipped } = planRevert(plan, now);
    expect(reverts.map(({ streamId }) => streamId)).toEqual(['mococo-solo']);
    expect(skipped).toEqual(['joint-missing', 'fuwawa-solo', 'pov']);
  });
});

describe('findNearMisses', () => {
  it('lists the videos left with both whose title hints at one', () => {
    const titles = [
      '【FUWAWA SOLO CONCERT WATCHALONG】',
      'モココのソロ歌枠',
      'song (mococo ver．)',
      "fuwawa's 1st time solo singin'",
      // Not these: no name, no hint, or already given to one.
      '【FUBUKI SOLO CONCERT WATCHALONG】【FUWAMOCO】',
      '【MOCOCO POV】',
      'game【MOCOCO SOLO】',
    ];
    const rows = titles.map((title, i) => row(`v${i}`, title, [FUWAWA]));
    expect(findNearMisses(rows).map(({ streamId }) => streamId)).toEqual(['v0', 'v1', 'v2', 'v3']);
    expect(findNearMisses([row('UrLISw5iDWU', titles[3], [FUWAWA])])).toEqual([]);
  });
});

describe('parseRecord', () => {
  const text = (changes = {}) =>
    JSON.stringify({
      mode: 'dry-run',
      target: 'db:5432/x',
      repairs: planSharedChannelRepairs(ROWS),
      ...changes,
    });

  it('reads the record of the right run and database', () => {
    expect(parseRecord(text(), 'dry-run', 'db:5432/x').repairs).toHaveLength(4);
  });

  it.each([
    ['another kind of run', text({ mode: 'apply' }), 'must be "dry-run"'],
    ['another database', text({ target: 'other:5432/x' }), 'the target is db:5432/x'],
    ['another file', '[]', 'not a record'],
    ['a broken change', text({ repairs: [{ streamId: 'x' }] }), 'not a record'],
  ])('refuses %s', (_, content, message) => {
    expect(() => parseRecord(content, 'dry-run', 'db:5432/x')).toThrow(message);
  });
});
