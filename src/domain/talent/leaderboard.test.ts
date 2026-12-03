import { describe, expect, it } from 'vitest';
import type { Stream, Talent } from '../types';
import { type AirtimeEntry, airtimeByBranch, buildAirtimeLeaderboard } from './leaderboard';

const talent = (id: string): Talent => ({
  id,
  name: id,
  generation: 'gen1',
  debutDate: '2020-01-01',
  birthday: null,
  color: '#ffffff',
});

const hosted = (id: string, hostId: string, durationMin: number): Stream => ({
  id,
  title: id,
  hostId,
  startedAt: '2024-01-01T00:00:00Z',
  durationMin,
  kind: 'solo',
  participantIds: [hostId],
  tags: [],
});

describe('buildAirtimeLeaderboard', () => {
  const talents = [talent('a'), talent('b'), talent('c')];

  it('ranks by hosted live-minutes, descending', () => {
    const board = buildAirtimeLeaderboard(talents, [
      hosted('s1', 'a', 60),
      hosted('s2', 'b', 120),
      hosted('s3', 'a', 30),
    ]);
    expect(board.map((e) => e.talentId)).toEqual(['b', 'a']);
    expect(board[1]).toMatchObject({ talentId: 'a', streamCount: 2, liveMinutes: 90 });
  });

  it('credits airtime to the host only (no collab double-count)', () => {
    const collab: Stream = {
      id: 's',
      title: 's',
      hostId: 'a',
      startedAt: '2024-01-01T00:00:00Z',
      durationMin: 100,
      kind: 'collab',
      participantIds: ['a', 'b', 'c'],
      tags: [],
    };
    const board = buildAirtimeLeaderboard(talents, [collab]);
    expect(board).toHaveLength(1);
    expect(board[0]).toMatchObject({ talentId: 'a', liveMinutes: 100 });
  });

  it('omits talents who hosted nothing', () => {
    const board = buildAirtimeLeaderboard(talents, [hosted('s1', 'a', 60)]);
    expect(board.map((e) => e.talentId)).toEqual(['a']);
  });

  it('applies a limit', () => {
    const board = buildAirtimeLeaderboard(
      talents,
      [hosted('s1', 'a', 60), hosted('s2', 'b', 120), hosted('s3', 'c', 30)],
      { limit: 2 },
    );
    expect(board.map((e) => e.talentId)).toEqual(['b', 'a']);
  });

  it('breaks ties by stream count, then name', () => {
    const board = buildAirtimeLeaderboard(talents, [
      hosted('s1', 'b', 60),
      hosted('s2', 'a', 30),
      hosted('s3', 'a', 30),
    ]);
    // Equal minutes (60) → more streams first (a: 2 vs b: 1).
    expect(board.map((e) => e.talentId)).toEqual(['a', 'b']);
  });
});

describe('airtimeByBranch', () => {
  const entry = (
    talentId: string,
    name: string,
    generation: AirtimeEntry['generation'],
    liveMinutes: number,
  ): AirtimeEntry => ({
    talentId,
    name,
    color: '#ffffff',
    generation,
    streamCount: 1,
    liveMinutes,
  });

  it('groups by branch, JP first, with names in order and not by airtime', () => {
    const groups = airtimeByBranch(
      [
        entry('kobo', 'こぼ・かなえる', 'id_gen3', 900),
        entry('suisei', '星街すいせい', 'gen0', 100),
        entry('miko', 'さくらみこ', 'gen0', 5_000),
        entry('ame', 'ワトソン・アメリア', 'en_myth', 50),
      ],
      'ja',
    );
    expect(groups.map((group) => group.branch)).toEqual(['JP', 'EN', 'ID']);
    expect(groups[0].entries.map((e) => e.talentId)).toEqual(['miko', 'suisei']);
  });

  it('orders by the romanized names when given, so kanji follow their reading', () => {
    const groups = airtimeByBranch(
      [entry('watame', '角巻わため', 'gen4', 1), entry('mio', '大神ミオ', 'gamers', 1)],
      'ja',
      new Map([
        ['watame', 'Tsunomaki Watame'],
        ['mio', 'Ookami Mio'],
      ]),
    );
    expect(groups[0].entries.map((e) => e.talentId)).toEqual(['mio', 'watame']);
  });

  it('leaves out a branch with nobody in it', () => {
    const groups = airtimeByBranch([entry('miko', 'さくらみこ', 'gen0', 1)], 'ja');
    expect(groups.map((group) => group.branch)).toEqual(['JP']);
    expect(airtimeByBranch([], 'ja')).toEqual([]);
  });
});
