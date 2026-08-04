import { describe, expect, it } from 'vitest';

import { type BoardEntry, withObjectRefs } from './board-rows';
import { UNKNOWN_TALENT_COLOR } from './refs';

const roster = new Map([
  ['pekora', { name: '兎田ぺこら', color: '#65c3e8' }],
  ['marine', { name: '宝鐘マリン', color: '#e0304f' }],
]);

const entries: (BoardEntry & { viewsPerDay: number })[] = [
  { talentId: 'pekora', videoId: 'v1', title: 'first', viewsPerDay: 10 },
  { talentId: 'ghost', videoId: 'v2', title: 'second', viewsPerDay: 20 },
  { talentId: 'marine', videoId: 'v3', title: 'third', viewsPerDay: 30 },
];

describe('withObjectRefs', () => {
  it('resolves each entry into a talent ref and a video ref', () => {
    const [first] = withObjectRefs([entries[0]], roster);
    expect(first.talent).toEqual({ id: 'pekora', name: '兎田ぺこら', color: '#65c3e8' });
    expect(first.video).toEqual({
      id: 'v1',
      title: 'first',
      watchUrl: 'https://www.youtube.com/watch?v=v1',
    });
  });

  it('keeps the entry itself so the board can read its own metrics', () => {
    const [first] = withObjectRefs([entries[0]], roster);
    expect(first.entry.viewsPerDay).toBe(10);
  });

  it('drops entries whose talent is not in the roster', () => {
    const rows = withObjectRefs(entries, roster);
    expect(rows.map((row) => row.video.id)).toEqual(['v1', 'v3']);
    // Never the unknown-talent fallback: these curated boards drop rather than
    // display a bare slug where a talent name belongs.
    expect(rows.some((row) => row.talent.color === UNKNOWN_TALENT_COLOR)).toBe(false);
  });

  it('preserves the ORIGINAL index so a dropped entry does not shift the ranks below it', () => {
    const rows = withObjectRefs(entries, roster);
    expect(rows.map((row) => row.index)).toEqual([0, 2]);
  });

  it('returns an empty list for empty input', () => {
    expect(withObjectRefs([], roster)).toEqual([]);
  });
});
