import { describe, expect, it } from 'vitest';
import type { BranchId, Stream, Talent } from '../types';
import {
  type BranchCollabMatrix,
  buildBranchCollabMatrix,
  buildBranchMatrixByYear,
} from './branch-matrix';

const talent = (id: string, generation: Talent['generation']): Talent => ({
  id,
  name: id,
  generation,
  debutDate: '2020-01-01',
  birthday: null,
  color: '#ffffff',
});

const collab = (id: string, participantIds: string[]): Stream => ({
  id,
  title: id,
  hostId: participantIds[0],
  startedAt: '2024-01-01T00:00:00Z',
  durationMin: 60,
  kind: 'collab',
  participantIds,
  tags: [],
});

const talents = [
  talent('jp1', 'gen1'),
  talent('jp2', 'gen2'),
  talent('en1', 'en_myth'),
  talent('id1', 'id_gen1'),
];

const cell = (m: BranchCollabMatrix, source: BranchId, target: BranchId) =>
  m.cells.find((c) => c.source === source && c.target === target)!;

describe('buildBranchCollabMatrix', () => {
  it('returns a full square matrix in branch order', () => {
    const m = buildBranchCollabMatrix(talents, []);
    expect(m.branches).toEqual(['JP', 'EN', 'ID']);
    expect(m.cells).toHaveLength(9);
    expect(m.max).toBe(0);
  });

  it('counts cross-branch bridges symmetrically, not on the diagonal', () => {
    const m = buildBranchCollabMatrix(talents, [collab('s', ['jp1', 'en1'])]);
    expect(cell(m, 'JP', 'EN').collabStreams).toBe(1);
    expect(cell(m, 'EN', 'JP').collabStreams).toBe(1);
    expect(cell(m, 'JP', 'JP').collabStreams).toBe(0);
    expect(cell(m, 'EN', 'EN').collabStreams).toBe(0);
  });

  it('counts intra-branch collabs on the diagonal', () => {
    const m = buildBranchCollabMatrix(talents, [collab('s', ['jp1', 'jp2'])]);
    expect(cell(m, 'JP', 'JP').collabStreams).toBe(1);
    expect(cell(m, 'JP', 'EN').collabStreams).toBe(0);
  });

  it('handles a multi-branch stream (all pairs + applicable diagonal)', () => {
    const m = buildBranchCollabMatrix(talents, [collab('s', ['jp1', 'jp2', 'en1', 'id1'])]);
    expect(cell(m, 'JP', 'JP').collabStreams).toBe(1); // two JP talents
    expect(cell(m, 'JP', 'EN').collabStreams).toBe(1);
    expect(cell(m, 'JP', 'ID').collabStreams).toBe(1);
    expect(cell(m, 'EN', 'ID').collabStreams).toBe(1);
    expect(cell(m, 'EN', 'EN').collabStreams).toBe(0);
  });

  it('ignores solo streams and unresolved participants', () => {
    const solo: Stream = { ...collab('a', ['jp1']), kind: 'solo' };
    const m = buildBranchCollabMatrix(talents, [solo, collab('b', ['jp1', 'ghost'])]);
    expect(m.max).toBe(0);
  });
});

describe('buildBranchMatrixByYear', () => {
  it('counts the year in Japan, like the share of collabs', () => {
    // 2024-12-31 16:00 UTC is 2025-01-01 01:00 in Japan.
    const late = { ...collab('s', ['jp1', 'en1']), startedAt: '2024-12-31T16:00:00Z' };
    const result = buildBranchMatrixByYear(talents, [late]);
    expect(result.years).toEqual([2025]);
  });

  it('skips an unreadable date', () => {
    const bad = { ...collab('s', ['jp1', 'en1']), startedAt: 'not a date' };
    expect(buildBranchMatrixByYear(talents, [bad]).years).toEqual([]);
  });
});
