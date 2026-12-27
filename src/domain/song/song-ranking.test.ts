import { describe, expect, it } from 'vitest';

import {
  buildPassedDownRows,
  orderedSingerIds,
  type PassedDownSong,
  type SongVersionRef,
} from './song-ranking';

const ref = (hostId: string, startedAt: string): SongVersionRef => ({
  hostId,
  participantIds: [hostId],
  startedAt,
});

describe('orderedSingerIds', () => {
  it('orders distinct hosts by first appearance (earliest → latest)', () => {
    expect(
      orderedSingerIds([
        ref('marine', '2024-03-01T00:00:00Z'),
        ref('pekora', '2023-01-01T00:00:00Z'),
        ref('noel', '2023-08-01T00:00:00Z'),
      ]),
    ).toEqual(['pekora', 'noel', 'marine']);
  });

  it('lists a host that sang multiple versions once, at its earliest', () => {
    expect(
      orderedSingerIds([
        ref('pekora', '2024-01-01T00:00:00Z'),
        ref('marine', '2023-06-01T00:00:00Z'),
        ref('pekora', '2022-01-01T00:00:00Z'), // pekora's true first appearance
      ]),
    ).toEqual(['pekora', 'marine']); // pekora(2022) before marine(2023)
  });

  it('breaks a same-timestamp tie by host id, deterministically', () => {
    expect(
      orderedSingerIds([ref('zeta', '2024-01-01T00:00:00Z'), ref('alpha', '2024-01-01T00:00:00Z')]),
    ).toEqual(['alpha', 'zeta']);
  });

  it('returns an empty list for no versions', () => {
    expect(orderedSingerIds([])).toEqual([]);
  });
});

describe('buildPassedDownRows', () => {
  const song = (
    songKey: string,
    videoCount: number,
    talentCount: number,
    versions: SongVersionRef[],
  ): PassedDownSong => ({ songKey, displayName: songKey, videoCount, talentCount, versions });

  it('shapes rows with ordered singers + sample size, no rank field', () => {
    const rows = buildPassedDownRows([
      song('idol', 3, 3, [
        ref('marine', '2024-03-01T00:00:00Z'),
        ref('pekora', '2023-01-01T00:00:00Z'),
        ref('noel', '2023-08-01T00:00:00Z'),
      ]),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      songKey: 'idol',
      displayName: 'idol',
      videoCount: 3,
      talentCount: 3,
      singerIds: ['pekora', 'noel', 'marine'],
    });
    // No rank/position is ever attached to a row (no-shaming G3 — songs order, talents don't rank).
    expect(rows[0]).not.toHaveProperty('rank');
  });

  it('drops songs without a real lineage (< minVideos)', () => {
    const rows = buildPassedDownRows([
      song('lonely', 1, 1, [ref('pekora', '2024-01-01T00:00:00Z')]),
      song('shared', 2, 2, [
        ref('pekora', '2024-01-01T00:00:00Z'),
        ref('marine', '2024-02-01T00:00:00Z'),
      ]),
    ]);
    expect(rows.map((r) => r.songKey)).toEqual(['shared']);
  });

  it('orders most-covered first and breaks ties by song key', () => {
    const rows = buildPassedDownRows([
      song('bbb', 2, 2, [ref('a', '2024-01-01T00:00:00Z'), ref('b', '2024-02-01T00:00:00Z')]),
      song('aaa', 2, 2, [ref('a', '2024-01-01T00:00:00Z'), ref('b', '2024-02-01T00:00:00Z')]),
      song('big', 5, 4, [ref('a', '2024-01-01T00:00:00Z'), ref('b', '2024-02-01T00:00:00Z')]),
    ]);
    // big(5) first; then the 2-version tie breaks by key: aaa before bbb.
    expect(rows.map((r) => r.songKey)).toEqual(['big', 'aaa', 'bbb']);
  });

  it('caps the board at the limit', () => {
    const songs = Array.from({ length: 8 }, (_, i) =>
      song(`s${i}`, 2, 2, [ref('a', '2024-01-01T00:00:00Z'), ref('b', '2024-02-01T00:00:00Z')]),
    );
    expect(buildPassedDownRows(songs, { limit: 3 })).toHaveLength(3);
  });

  it('returns an empty board for no songs', () => {
    expect(buildPassedDownRows([])).toEqual([]);
  });
});
