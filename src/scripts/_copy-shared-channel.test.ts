import { describe, expect, it } from 'vitest';

import { isSharedChannelRow, reconcileSharedCopy } from './_copy-shared-channel';

const FUWAWA = 'fuwawa-abyssgard';
const MOCOCO = 'mococo-abyssgard';

/** A row as an old local database has it: hosted by Fuwawa. */
const local = (title: string) => ({
  id: 'v',
  title,
  description: null,
  hostId: FUWAWA,
  startedAt: new Date('2026-10-01T00:00:00Z'),
  durationMin: 60,
  kind: 'collab' as const,
  tags: [],
  rawTags: [],
});

describe('reconcileSharedCopy', () => {
  it('doesn’t undo the repair of a solo video', () => {
    const next = reconcileSharedCopy(local('game【MOCOCO SOLO】'), [FUWAWA, MOCOCO], [MOCOCO]);
    expect(next).toMatchObject({
      row: { hostId: MOCOCO, kind: 'solo' },
      participantIds: [MOCOCO],
      drop: [FUWAWA],
    });
  });

  it('keeps both on a video of both, and the guests of either database', () => {
    const next = reconcileSharedCopy(local('karaoke'), [FUWAWA, 'kobo'], [FUWAWA, MOCOCO, 'miko']);
    expect(next.row).toMatchObject({ hostId: FUWAWA, kind: 'collab' });
    expect(next.participantIds).toEqual([FUWAWA, MOCOCO, 'miko', 'kobo']);
    expect(next.drop).toEqual([]);
  });

  it('only takes the videos hosted on the shared channel', () => {
    expect(isSharedChannelRow({ hostId: MOCOCO })).toBe(true);
    expect(isSharedChannelRow({ hostId: 'miko' })).toBe(false);
  });
});
