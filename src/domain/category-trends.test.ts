import { describe, expect, it } from 'vitest';

import { buildCategoryTrends, primaryCategory } from './category-trends';
import type { Stream } from './types';

const make = (
  id: string,
  startedAt: string,
  tags: string[],
  durationMin = 60,
  kind: Stream['kind'] = 'solo',
): Stream => ({
  id,
  title: id,
  hostId: 'x',
  startedAt,
  durationMin,
  kind,
  participantIds: ['x'],
  tags,
});

describe('primaryCategory', () => {
  it('picks the first tag that is a known category', () => {
    expect(primaryCategory(make('a', '2024-01-01T00:00:00Z', ['Minecraft', 'game']))).toBe('game');
  });

  it('canonicalises casing to the vocabulary id', () => {
    expect(primaryCategory(make('a', '2024-01-01T00:00:00Z', ['ASMR']))).toBe('asmr');
  });

  it('falls back to "other" when no category tag is present', () => {
    expect(primaryCategory(make('a', '2024-01-01T00:00:00Z', ['Minecraft']))).toBe('other');
    expect(primaryCategory(make('a', '2024-01-01T00:00:00Z', []))).toBe('other');
  });
});

describe('buildCategoryTrends', () => {
  it('buckets by month and splits streams by primary category', () => {
    const t = buildCategoryTrends(
      [
        make('a', '2024-03-04T00:00:00Z', ['game'], 60),
        make('b', '2024-03-20T00:00:00Z', ['game'], 30),
        make('c', '2024-03-10T00:00:00Z', ['singing_stream'], 45),
        make('d', '2024-04-01T00:00:00Z', ['chatting'], 90),
      ],
      'month',
    );

    expect(t.buckets.map((b) => b.key)).toEqual(['2024-03', '2024-04']);
    expect(t.buckets[0].total).toBe(3);
    expect(t.buckets[0].counts.game).toBe(2);
    expect(t.buckets[0].counts.singing_stream).toBe(1);
    expect(t.buckets[0].minutes.game).toBe(90);
    expect(t.buckets[1].counts.chatting).toBe(1);
  });

  it('keeps the stacked total equal to the stream count (no double-count)', () => {
    // A stream carrying two category tags is attributed to the first one only.
    const t = buildCategoryTrends(
      [make('a', '2024-03-04T00:00:00Z', ['game', 'chatting'])],
      'month',
    );
    expect(t.buckets[0].total).toBe(1);
    expect(t.buckets[0].counts.game).toBe(1);
    expect(t.buckets[0].counts.chatting).toBe(0);
  });

  it('only reports categories that actually occur, in canonical order', () => {
    const t = buildCategoryTrends(
      [
        make('a', '2024-03-04T00:00:00Z', ['chatting']),
        make('b', '2024-03-05T00:00:00Z', ['game']),
      ],
      'month',
    );
    // STREAM_CATEGORIES order is game … chatting, so game precedes chatting.
    expect(t.categories).toEqual(['game', 'chatting']);
  });

  it('tracks the per-metric maxima for y-scaling', () => {
    const t = buildCategoryTrends(
      [
        make('a', '2024-03-04T00:00:00Z', ['game'], 100),
        make('b', '2024-04-04T00:00:00Z', ['game'], 20),
        make('c', '2024-04-05T00:00:00Z', ['game'], 20),
      ],
      'month',
    );
    expect(t.maxTotalStreams).toBe(2); // April has 2 streams
    expect(t.maxTotalMinutes).toBe(100); // March has 100 minutes
  });

  it('skips unparseable dates and returns an empty result for no streams', () => {
    expect(buildCategoryTrends([make('bad', 'nope', ['game'])], 'month').buckets).toEqual([]);
    const empty = buildCategoryTrends([], 'month');
    expect(empty.buckets).toEqual([]);
    expect(empty.categories).toEqual([]);
    expect(empty.maxTotalStreams).toBe(0);
  });
});
