import { describe, expect, it } from 'vitest';
import { type CollabRow, planCollabRepairs } from './_repair-collab';

const NAMES: Record<string, string[]> = {
  nene: ['Momosuzu Nene', '桃鈴ねね'],
  suisei: ['Hoshimachi Suisei', '星街すいせい'],
  miko: ['Sakura Miko', 'さくらみこ'],
  towa: ['Tokoyami Towa', '常闇トワ'],
  mio: ['Ookami Mio', '大神ミオ'],
  flare: ['Shiranui Flare', '不知火フレア'],
  fubuki: ['Shirakami Fubuki', '白上フブキ'],
};
const lookup = (id: string): readonly string[] => NAMES[id] ?? [];

describe('planCollabRepairs', () => {
  it('plans a collab→solo repair when only the host remains', () => {
    const rows: CollabRow[] = [
      {
        id: 'v1',
        title: 'ビビデバ / 星街すいせい full covered by ねね',
        hostId: 'nene',
        participantIds: ['nene', 'suisei'],
      },
    ];
    expect(planCollabRepairs(rows, lookup)).toEqual([
      {
        streamId: 'v1',
        title: 'ビビデバ / 星街すいせい full covered by ねね',
        hostId: 'nene',
        removed: ['suisei'],
        remaining: ['nene'],
        afterKind: 'solo',
      },
    ]);
  });

  it('drops a phantom edge but keeps a still-multi collab as collab', () => {
    // flare hosts a cover crediting suisei (absent), but fubuki actually co-sang.
    const rows: CollabRow[] = [
      {
        id: 'v2',
        title: '星街すいせいの曲を歌ってみた',
        hostId: 'flare',
        participantIds: ['flare', 'fubuki', 'suisei'],
      },
    ];
    const [repair] = planCollabRepairs(rows, lookup);
    expect(repair.removed).toEqual(['suisei']);
    expect(repair.remaining).toEqual(['flare', 'fubuki']);
    expect(repair.afterKind).toBe('collab');
  });

  it('leaves genuine duet covers and non-cover collabs untouched', () => {
    const rows: CollabRow[] = [
      {
        id: 'v3',
        title: '晩餐歌 / 常闇トワ × 大神ミオ (cover)',
        hostId: 'towa',
        participantIds: ['towa', 'mio'],
      },
      {
        id: 'v4',
        title: 'miComet 踊ってみた',
        hostId: 'suisei',
        participantIds: ['suisei', 'miko'],
      },
      {
        id: 'v5',
        title: '【Minecraft】ホロライブ大運動会',
        hostId: 'miko',
        participantIds: ['miko', 'suisei'],
      },
    ];
    expect(planCollabRepairs(rows, lookup)).toEqual([]);
  });

  it('is idempotent — an already-repaired (solo-shaped) row yields nothing', () => {
    const rows: CollabRow[] = [
      {
        id: 'v1',
        title: 'ビビデバ / 星街すいせい covered by ねね',
        hostId: 'nene',
        participantIds: ['nene'],
      },
    ];
    expect(planCollabRepairs(rows, lookup)).toEqual([]);
  });

  it('keeps both owners of a shared channel on their cover (#532)', () => {
    const rows: CollabRow[] = [
      {
        id: 'v6',
        title: '怪物 covered by the fluffy one, Mococo Abyssgard',
        hostId: 'fuwawa-abyssgard',
        participantIds: ['fuwawa-abyssgard', 'mococo-abyssgard'],
      },
    ];
    expect(planCollabRepairs(rows, () => ['Mococo Abyssgard'])).toEqual([]);
  });
});
