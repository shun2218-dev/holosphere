import { describe, expect, it } from 'vitest';

import type { Stream, Talent } from '../types';
import { buildTagView } from './tag-view';

const talent = (id: string, debutDate: string): Talent =>
  ({
    id,
    name: id,
    generation: 'gen1',
    debutDate,
    birthday: null,
    color: '#fff',
  }) as Talent;

const stream = (id: string, hostId: string, startedAt: string, tags: string[]): Stream =>
  ({
    id,
    title: id,
    hostId,
    startedAt,
    durationMin: 60,
    kind: 'solo',
    participantIds: [hostId],
    tags,
  }) as Stream;

// Roster order is debut date: `early` before `late`.
const roster = [talent('early', '2018-01-01'), talent('late', '2022-01-01')];

const streams = [
  stream('s1', 'late', '2024-03-01T00:00:00Z', ['minecraft']),
  stream('s2', 'late', '2024-02-01T00:00:00Z', ['minecraft']),
  stream('s3', 'early', '2024-01-01T00:00:00Z', ['Minecraft']),
  stream('s4', 'early', '2024-04-01T00:00:00Z', ['apex']),
];

describe('buildTagView', () => {
  it('keeps only the streams carrying the tag', () => {
    const view = buildTagView(streams, roster, 'minecraft');
    expect(view.streamCount).toBe(3);
    expect(view.recent.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
  });

  it('matches case- and width-insensitively, like the rest of the tag vocabulary', () => {
    expect(buildTagView(streams, roster, 'MINECRAFT').streamCount).toBe(3);
    expect(buildTagView(streams, roster, 'ｍｉｎｅｃｒａｆｔ').streamCount).toBe(3);
  });

  it('orders streams newest first — recency is a fact, not a judgement', () => {
    const view = buildTagView(streams, roster, 'minecraft');
    expect(view.recent.map((s) => s.startedAt)).toEqual([
      '2024-03-01T00:00:00Z',
      '2024-02-01T00:00:00Z',
      '2024-01-01T00:00:00Z',
    ]);
  });

  it('caps the stream list at the limit while reporting the true total', () => {
    const view = buildTagView(streams, roster, 'minecraft', { limit: 2 });
    expect(view.recent).toHaveLength(2);
    expect(view.streamCount).toBe(3);
  });

  it('lists talents in ROSTER order, never by stream count (no-shaming)', () => {
    // `late` has 2 streams, `early` has 1 — a count sort would put `late` first.
    const view = buildTagView(streams, roster, 'minecraft');
    expect(view.talents.map((t) => t.talentId)).toEqual(['early', 'late']);
  });

  it('still reports each talent’s count as context', () => {
    const view = buildTagView(streams, roster, 'minecraft');
    expect(view.talents).toEqual([
      { talentId: 'early', streamCount: 1 },
      { talentId: 'late', streamCount: 2 },
    ]);
  });

  it('omits talents who have not streamed the tag', () => {
    const view = buildTagView(streams, roster, 'apex');
    expect(view.talents.map((t) => t.talentId)).toEqual(['early']);
  });

  it('returns an empty view for a tag nobody has used — not an error', () => {
    const view = buildTagView(streams, roster, 'no-such-tag');
    expect(view).toEqual({
      tag: 'no-such-tag',
      streamCount: 0,
      hostCount: 0,
      recent: [],
      talents: [],
    });
  });

  it('marks Shorts, whose pictures have dark sides', () => {
    const short = stream('s5', 'late', '2024-05-01T00:00:00Z', ['minecraft', 'shorts']);
    const view = buildTagView([...streams, short], roster, 'minecraft');
    expect(view.recent.map((s) => s.vertical)).toEqual([true, false, false, false]);
  });

  it('counts a host missing from the roster and their stream, but doesn’t list them', () => {
    const unknown = stream('s6', 'not-in-roster', '2024-06-01T00:00:00Z', ['minecraft']);
    const view = buildTagView([...streams, unknown], roster, 'minecraft');
    expect(view.streamCount).toBe(4);
    expect(view.hostCount).toBe(3);
    expect(view.recent[0].ownerIds).toEqual(['not-in-roster']);
    expect(view.talents.map((t) => t.talentId)).toEqual(['early', 'late']);
  });

  it('counts every host once, including those only in older streams', () => {
    const view = buildTagView(streams, roster, 'minecraft', { limit: 1 });
    expect(view.recent).toHaveLength(1);
    expect(view.hostCount).toBe(2);
  });

  it('still counts the hosts without a roster', () => {
    const view = buildTagView(streams, [], 'minecraft');
    expect(view.hostCount).toBe(2);
    expect(view.talents).toEqual([]);
  });

  it.each([
    [5, 5],
    [8, 8],
    [24, 24],
    [27, 27],
    [28, 27],
    [30, 27],
  ])('with %d videos, keeps the newest %d, newest first, and the true total', (total, kept) => {
    const many = Array.from({ length: total }, (_, i) =>
      stream(`m${i}`, 'late', `2024-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`, ['many']),
    );
    const view = buildTagView(many, roster, 'many');
    expect(view.recent.map(({ id }) => id)).toEqual(
      Array.from({ length: kept }, (_, i) => `m${total - 1 - i}`),
    );
    expect(view.streamCount).toBe(total);
  });

  it('handles an empty dataset', () => {
    expect(buildTagView([], [], 'minecraft').streamCount).toBe(0);
  });

  describe('other spellings of the same tag (#383)', () => {
    const games = [
      stream('t1', 'early', '2024-01-01T00:00:00Z', ['Tetris 99']),
      stream('t2', 'late', '2024-02-01T00:00:00Z', ['テトリス99']),
      stream('t3', 'late', '2024-03-01T00:00:00Z', ['Tetris 99', 'テトリス99']),
      stream('t4', 'late', '2024-04-01T00:00:00Z', ['Tetris Effect']),
      stream('c1', 'early', '2024-01-01T00:00:00Z', ['Corpse Party (2021)']),
      stream('c2', 'early', '2024-02-01T00:00:00Z', ['Corpse Party']),
      stream('c3', 'early', '2024-03-01T00:00:00Z', ['Corpse Party 2']),
    ];

    it('lists both spellings on either spelling’s page, a video with both once', () => {
      for (const tag of ['Tetris 99', 'テトリス99', 'tetris99']) {
        const view = buildTagView(games, roster, tag);
        expect(view.recent.map((s) => s.id)).toEqual(['t3', 't2', 't1']);
        expect(view.talents).toEqual([
          { talentId: 'early', streamCount: 1 },
          { talentId: 'late', streamCount: 2 },
        ]);
      }
    });

    it('folds the curated year variant but not a numbered sequel', () => {
      expect(buildTagView(games, roster, 'Corpse Party').recent.map((s) => s.id)).toEqual([
        'c2',
        'c1',
      ]);
      expect(buildTagView(games, roster, 'Corpse Party 2').recent.map((s) => s.id)).toEqual(['c3']);
    });

    it('keeps a tag without synonyms to its exact (case/width-folded) spelling', () => {
      expect(buildTagView(games, roster, 'Tetris Effect').recent.map((s) => s.id)).toEqual(['t4']);
      expect(buildTagView(games, roster, 'TetrisEffect').streamCount).toBe(0);
    });
  });
});
