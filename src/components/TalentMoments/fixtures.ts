import type { TalentMoment } from '@/domain/talent/moments';

/** A milestone record's kind, from its key, as `buildTalentMoments` sets it. */
const withMilestoneKind = (m: Omit<TalentMoment, 'milestoneKind'>): TalentMoment => ({
  ...m,
  milestoneKind:
    m.key.startsWith('record:') && m.key !== 'record:engagement' ? m.key.slice(7) : null,
});

/** Rows shaped like 星街すいせい's production data, for stories and tests. */
export const SUISEI_MOMENTS: TalentMoment[] = (
  [
    {
      key: 'spike:hanamuke',
      kind: 'music',
      date: '2026-10-14T15:30:00.000Z',
      title: '餞の鳥 / ときのそら × 星街すいせい(Cover)',
      videoId: 'hanamuke',
      value: '1日4,034コメント',
      note: '（ふだんは2以下）',
    },
    {
      key: 'spike:ghost',
      kind: 'music',
      date: '2026-08-03T00:00:00.000Z',
      title: 'GHOST / 星街すいせい(official)',
      videoId: 'ghost',
      value: '1日707コメント',
      note: '（ふだんは3以下）',
    },
    {
      key: 'spike:zatsudan',
      kind: 'stream',
      date: '2026-06-20T00:00:00.000Z',
      title: '【雑談】神戸ライブ・路上ライブ・新曲・盛り沢山情報',
      videoId: 'zatsudan',
      value: '1日512コメント',
      note: '（ふだんは40以下）',
    },
    {
      key: 'spike:tetris',
      kind: 'stream',
      date: '2026-02-11T00:00:00.000Z',
      title: '【テトリス99】久しぶりのテトリス！',
      videoId: 'tetris',
      value: '1日320コメント',
      note: '（ふだんは25以下）',
    },
    {
      key: 'record:most_viewed_stream',
      kind: 'record',
      date: '2024-03-22T00:00:00.000Z',
      title: 'ビビデバ / 星街すいせい(official)',
      videoId: 'bibi',
      value: '1.9億回',
      note: '（いちばん見られた）',
    },
    {
      key: 'record:nth_game_stream',
      kind: 'record',
      date: '2023-05-01T00:00:00.000Z',
      title: '【Minecraft】100回目の建築',
      videoId: 'mc100',
      value: 'Minecraftの100回目の配信',
      note: '',
    },
    {
      key: 'spike:stellar',
      kind: 'music',
      date: '2022-01-10T00:00:00.000Z',
      title: 'Stellar Stellar / 星街すいせい(official)',
      videoId: 'stellar',
      value: '1日1,203コメント',
      note: '（ふだんは9以下）',
    },
    {
      key: 'record:engagement',
      kind: 'record',
      date: null,
      title: 'バックステージ映像ダイジェスト【#星街すいせい50万人記念ライブ】',
      videoId: 'live50',
      value: '高評価とコメントの割合13.37%',
      note: '（いちばん高い）',
    },
  ] satisfies Omit<TalentMoment, 'milestoneKind'>[]
).map(withMilestoneKind);
