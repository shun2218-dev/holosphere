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
    expect(cell(m, 'JP', 'EN').sessions).toBe(1);
    expect(cell(m, 'EN', 'JP').sessions).toBe(1);
    expect(cell(m, 'JP', 'JP').sessions).toBe(0);
    expect(cell(m, 'EN', 'EN').sessions).toBe(0);
  });

  it('counts intra-branch collabs on the diagonal', () => {
    const m = buildBranchCollabMatrix(talents, [collab('s', ['jp1', 'jp2'])]);
    expect(cell(m, 'JP', 'JP').sessions).toBe(1);
    expect(cell(m, 'JP', 'EN').sessions).toBe(0);
  });

  it('handles a multi-branch stream (all pairs + applicable diagonal)', () => {
    const m = buildBranchCollabMatrix(talents, [collab('s', ['jp1', 'jp2', 'en1', 'id1'])]);
    expect(cell(m, 'JP', 'JP').sessions).toBe(1); // two JP talents
    expect(cell(m, 'JP', 'EN').sessions).toBe(1);
    expect(cell(m, 'JP', 'ID').sessions).toBe(1);
    expect(cell(m, 'EN', 'ID').sessions).toBe(1);
    expect(cell(m, 'EN', 'EN').sessions).toBe(0);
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

// #426: a cell counts sessions, like every other collab count.
describe('counting sessions', () => {
  const at = (startedAt: string, s: Stream): Stream => ({ ...s, startedAt });

  it('counts one event streamed from several channels once', () => {
    const views = [
      { ...collab('v1', ['jp1', 'jp2', 'en1']), hostId: 'jp1' },
      { ...collab('v2', ['jp1', 'jp2', 'en1']), hostId: 'jp2' },
      { ...collab('v3', ['jp1', 'jp2', 'en1']), hostId: 'en1' },
    ];
    const m = buildBranchCollabMatrix(talents, views);
    expect(cell(m, 'JP', 'EN').sessions).toBe(1);
    expect(cell(m, 'JP', 'JP').sessions).toBe(1);
  });

  it('keeps apart two collabs at the same time that share fewer than two people', () => {
    const m = buildBranchCollabMatrix(talents, [
      { ...collab('x', ['jp1', 'en1']), hostId: 'jp1' },
      { ...collab('y', ['jp2', 'en1']), hostId: 'jp2' },
    ]);
    expect(cell(m, 'JP', 'EN').sessions).toBe(2);
  });

  it('leaves Shorts out', () => {
    const short = { ...collab('s', ['jp1', 'en1']), durationMin: 1 };
    expect(buildBranchCollabMatrix(talents, [short]).max).toBe(0);
  });

  it('counts a session in its first video’s year, in Japan', () => {
    // 23:55 and 00:05 in Japan on New Year's Eve: one session, in 2024.
    const views = [
      at('2024-12-31T14:55:00Z', { ...collab('v1', ['jp1', 'en1']), hostId: 'jp1' }),
      at('2024-12-31T15:05:00Z', { ...collab('v2', ['jp1', 'en1']), hostId: 'en1' }),
    ];
    const result = buildBranchMatrixByYear(talents, views);
    expect(result.years).toEqual([2024, 2025]);
    expect(cell(result.byYear[2024], 'JP', 'EN').sessions).toBe(1);
    expect(cell(result.byYear[2025], 'JP', 'EN').sessions).toBe(0);
    expect(cell(result.all, 'JP', 'EN').sessions).toBe(1);
  });

  it('counts an undated collab all time, in no year', () => {
    const result = buildBranchMatrixByYear(talents, [
      at('not a date', collab('u', ['jp1', 'en1'])),
      at('2024-06-01T00:00:00Z', collab('d', ['jp1', 'en1'])),
    ]);
    expect(cell(result.all, 'JP', 'EN').sessions).toBe(2);
    expect(cell(result.byYear[2024], 'JP', 'EN').sessions).toBe(1);
  });
});
