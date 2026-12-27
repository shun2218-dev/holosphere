import { describe, expect, it } from 'vitest';

import {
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
