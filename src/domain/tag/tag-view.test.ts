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
    expect(view).toEqual({ tag: 'no-such-tag', streamCount: 0, recent: [], talents: [] });
  });

  it('handles an empty dataset', () => {
    expect(buildTagView([], [], 'minecraft').streamCount).toBe(0);
  });
});
