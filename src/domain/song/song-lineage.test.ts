import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { pioneerOf, sortLineage } from './song-lineage';

const makeVideo = (id: string, startedAt: string, viewCount: number | null = 1000): MusicVideo => ({
  id,
  title: `Cover ${id}`,
  hostId: `talent-${id}`,
  participantIds: [`talent-${id}`],
  startedAt,
  durationMin: 4,
  kind: 'solo',
  tags: ['cover', 'ビビデバ'],
  viewCount,
  likeCount: null,
  commentCount: null,
});

const a = makeVideo('a', '2022-03-01T00:00:00.000Z', 500);
const b = makeVideo('b', '2022-11-01T00:00:00.000Z', 9000);
const c = makeVideo('c', '2024-06-01T00:00:00.000Z', 3000);
const hidden = makeVideo('d', '2023-01-01T00:00:00.000Z', null);

describe('pioneerOf', () => {
  it('returns the chronologically first video', () => {
    expect(pioneerOf([c, b, a, hidden])?.id).toBe('a');
  });

  it('breaks a startedAt tie by id, deterministically', () => {
    const twinA = makeVideo('x', '2022-03-01T00:00:00.000Z');
    const twinB = makeVideo('y', '2022-03-01T00:00:00.000Z');
    expect(pioneerOf([twinB, twinA])?.id).toBe('x');
    expect(pioneerOf([twinA, twinB])?.id).toBe('x');
  });

  it('returns null for an empty song', () => {
    expect(pioneerOf([])).toBeNull();
  });
});

describe('sortLineage (chrono — the default, hard gate G1)', () => {
  it('orders ascending by startedAt regardless of input order', () => {
    const lineage = sortLineage([c, b, hidden, a]);
    expect(lineage.map((entry) => entry.id)).toEqual(['a', 'b', 'd', 'c']);
  });

  it('returns [] for no videos', () => {
    expect(sortLineage([])).toEqual([]);
  });
});

describe('sortLineage (views — opt-in only)', () => {
  it('orders by views descending with hidden counts last', () => {
    const lineage = sortLineage([a, b, c, hidden], 'views');
    expect(lineage.map((entry) => entry.id)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('breaks equal view counts chronologically', () => {
    const tieEarly = makeVideo('e1', '2020-01-01T00:00:00.000Z', 100);
    const tieLate = makeVideo('e2', '2021-01-01T00:00:00.000Z', 100);
    const lineage = sortLineage([tieLate, tieEarly], 'views');
    expect(lineage.map((entry) => entry.id)).toEqual(['e1', 'e2']);
  });
});
