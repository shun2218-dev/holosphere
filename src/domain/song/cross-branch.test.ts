import { describe, expect, it } from 'vitest';
import type { GenerationId, Talent } from '../types';
import type { MusicVideo } from '../video/music';
import { crossBranchOf } from './cross-branch';

const talent = (id: string, generation: GenerationId, color = '#fff'): Talent => ({
  id,
  name: id,
  generation,
  debutDate: '2020-01-01',
  birthday: null,
  color,
});

// A small cross-branch roster: JP (gen3), EN (myth), ID (gen1).
const roster: Talent[] = [
  talent('nene', 'gen5', '#f5a'),
  talent('suisei', 'gen0', '#5be'),
  talent('mori', 'en_myth', '#e33'),
  talent('luna', 'holox', '#fab'), // holox → JP
  talent('moona', 'id_gen1', '#33e'),
];

const video = (id: string, hostId: string, startedAt: string): MusicVideo => ({
  id,
  title: `Cover ${id}`,
  hostId,
  participantIds: [hostId],
  startedAt,
  durationMin: 4,
  kind: 'solo',
  tags: ['cover', 'song'],
  viewCount: 1000,
  likeCount: null,
  commentCount: null,
});

describe('crossBranchOf', () => {
  it('groups by host branch in canonical BRANCHES order', () => {
    const groups = crossBranchOf(
      [
        video('a', 'mori', '2023-01-01T00:00:00Z'), // EN
        video('b', 'nene', '2022-01-01T00:00:00Z'), // JP
        video('c', 'moona', '2024-01-01T00:00:00Z'), // ID
      ],
      roster,
    );
    expect(groups.map((g) => g.branch)).toEqual(['JP', 'EN', 'ID']);
  });

  it('returns [] when the song lives in a single branch only', () => {
    const groups = crossBranchOf(
      [
        video('a', 'nene', '2022-01-01T00:00:00Z'), // JP
        video('b', 'luna', '2023-01-01T00:00:00Z'), // JP (holox)
      ],
      roster,
    );
    expect(groups).toEqual([]);
  });

  it('lists a branch’s singers in first-sung order, deduped, with version counts', () => {
    const groups = crossBranchOf(
      [
        video('a', 'suisei', '2021-06-01T00:00:00Z'), // JP, first
        video('b', 'nene', '2022-01-01T00:00:00Z'), // JP, second singer
        video('c', 'suisei', '2022-05-01T00:00:00Z'), // JP, suisei again
        video('d', 'mori', '2023-01-01T00:00:00Z'), // EN
      ],
      roster,
    );
    const jp = groups.find((g) => g.branch === 'JP');
    expect(jp?.versionCount).toBe(3);
    expect(jp?.talents.map((t) => t.id)).toEqual(['suisei', 'nene']);
    expect(jp?.talents[0]?.color).toBe('#5be');
  });

  it('drops versions whose host is unknown to the roster', () => {
    const groups = crossBranchOf(
      [
        video('a', 'ghost', '2022-01-01T00:00:00Z'), // not in roster
        video('b', 'nene', '2022-02-01T00:00:00Z'), // JP
        video('c', 'mori', '2023-01-01T00:00:00Z'), // EN
      ],
      roster,
    );
    expect(groups.map((g) => g.branch)).toEqual(['JP', 'EN']);
    expect(groups.reduce((sum, g) => sum + g.versionCount, 0)).toBe(2);
  });

  it('returns [] for an empty catalog slice', () => {
    expect(crossBranchOf([], roster)).toEqual([]);
  });
});
