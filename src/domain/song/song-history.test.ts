import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { buildSongHistory } from './song-history';

const video = (id: string, startedAt: string, kind: 'cover' | 'original'): MusicVideo => ({
  id,
  title: `${kind} ${id}`,
  hostId: 'talent',
  participantIds: ['talent'],
  startedAt,
  durationMin: 4,
  kind: 'solo',
  tags: [kind, 'song'],
  viewCount: 1000,
  likeCount: null,
  commentCount: null,
});

describe('buildSongHistory', () => {
  it('returns [] for an empty discography', () => {
    expect(buildSongHistory([])).toEqual([]);
  });

  it('flags a single cover as both debut and first cover on one entry', () => {
    const entries = buildSongHistory([video('a', '2021-01-01T00:00:00Z', 'cover')]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.milestones).toEqual(['debut', 'first_cover']);
    expect(entries[0]?.yearLabel).toBe(2021);
  });

  it('marks debut, first cover, first original, and latest original across the arc', () => {
    const entries = buildSongHistory([
      video('cov1', '2020-05-01T00:00:00Z', 'cover'), // debut + first cover
      video('org1', '2021-03-01T00:00:00Z', 'original'), // first original
      video('cov2', '2022-01-01T00:00:00Z', 'cover'),
      video('org2', '2023-07-01T00:00:00Z', 'original'), // latest original
    ]);
    // cov2 carries no milestone → not in the arc.
    expect(entries.map((e) => e.video.id)).toEqual(['cov1', 'org1', 'org2']);
    expect(entries[0]?.milestones).toEqual(['debut', 'first_cover']);
    expect(entries[1]?.milestones).toEqual(['first_original']);
    expect(entries[2]?.milestones).toEqual(['latest_original']);
  });

  it('does not add latest_original when there is only one original', () => {
    const entries = buildSongHistory([
      video('cov1', '2020-05-01T00:00:00Z', 'cover'),
      video('org1', '2021-03-01T00:00:00Z', 'original'),
    ]);
    const org = entries.find((e) => e.video.id === 'org1');
    expect(org?.milestones).toEqual(['first_original']);
  });

  it('collapses debut + first original onto one entry when the debut is an original', () => {
    const entries = buildSongHistory([
      video('org1', '2020-01-01T00:00:00Z', 'original'), // debut AND first original
      video('cov1', '2021-01-01T00:00:00Z', 'cover'), // first cover
      video('org2', '2022-01-01T00:00:00Z', 'original'), // latest original
    ]);
    expect(entries[0]?.video.id).toBe('org1');
    expect(entries[0]?.milestones).toEqual(['debut', 'first_original']);
    expect(entries[1]?.milestones).toEqual(['first_cover']);
    expect(entries[2]?.milestones).toEqual(['latest_original']);
  });

  it('orders deterministically and labels a new year only on its first entry', () => {
    // 'a' (cover) and 'b' (original) share the instant; chronoCompare tie-breaks
    // by id → 'a' first, so 'a' is the debut + first cover and 'b' the first original.
    const entries = buildSongHistory([
      video('b', '2021-06-01T00:00:00Z', 'original'),
      video('a', '2021-06-01T00:00:00Z', 'cover'),
      video('c', '2022-01-01T00:00:00Z', 'original'), // latest original, new year
    ]);
    expect(entries.map((e) => e.video.id)).toEqual(['a', 'b', 'c']);
    expect(entries[0]?.yearLabel).toBe(2021);
    expect(entries[1]?.yearLabel).toBeNull();
    expect(entries[2]?.yearLabel).toBe(2022);
  });
});
