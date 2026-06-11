import { describe, expect, it } from 'vitest';

import { buildTimeline, collectTags, filterStreamsByTags } from './timeline';
import type { Stream } from './types';

const make = (
  id: string,
  startedAt: string,
  kind: Stream['kind'],
  tags: string[] = [],
): Stream => ({
  id,
  title: id,
  hostId: 'x',
  startedAt,
  durationMin: 60,
  kind,
  participantIds: ['x'],
  tags,
});

describe('filterStreamsByTags', () => {
  const streams = [
    make('a', '2024-01-01T00:00:00Z', 'solo', ['minecraft', 'building']),
    make('b', '2024-01-02T00:00:00Z', 'solo', ['apex', 'fps']),
    make('c', '2024-01-03T00:00:00Z', 'solo', ['singing']),
  ];

  it('returns everything (a copy) when no tags are selected', () => {
    const result = filterStreamsByTags(streams, []);
    expect(result).toHaveLength(3);
    expect(result).not.toBe(streams);
  });

  it('matches with OR semantics across selected tags', () => {
    expect(filterStreamsByTags(streams, ['fps']).map((s) => s.id)).toEqual(['b']);
    expect(filterStreamsByTags(streams, ['minecraft', 'singing']).map((s) => s.id)).toEqual([
      'a',
      'c',
    ]);
  });

  it('returns nothing when no stream carries a selected tag', () => {
    expect(filterStreamsByTags(streams, ['gta'])).toEqual([]);
  });
});

describe('collectTags', () => {
  it('returns the distinct tag set, sorted', () => {
    const streams = [
      make('a', '2024-01-01T00:00:00Z', 'solo', ['b', 'a']),
      make('c', '2024-01-02T00:00:00Z', 'solo', ['a', 'c']),
    ];
    expect(collectTags(streams)).toEqual(['a', 'b', 'c']);
  });

  it('orders by code point — never by runtime locale (hydration safety)', () => {
    // localeCompare collates Japanese differently per runtime locale; the chip
    // order must be identical on the en server and a ja browser, so the sort
    // is plain code-point order: ASCII before kana before kanji here.
    const streams = [make('a', '2024-01-01T00:00:00Z', 'solo', ['金策', 'ホロ缶', 'Minecraft'])];
    expect(collectTags(streams)).toEqual(['Minecraft', 'ホロ缶', '金策']);
  });
});

describe('buildTimeline', () => {
  it('buckets by UTC day and counts solo vs collab', () => {
    const t = buildTimeline(
      [
        make('a', '2024-03-04T01:00:00Z', 'solo'),
        make('b', '2024-03-04T23:00:00Z', 'collab'),
        make('c', '2024-03-05T05:00:00Z', 'collab'),
      ],
      'day',
    );
    expect(t.buckets.map((b) => b.key)).toEqual(['2024-03-04', '2024-03-05']);
    expect(t.buckets[0]).toMatchObject({ total: 2, solo: 1, collab: 1 });
    expect(t.buckets[1]).toMatchObject({ total: 1, solo: 0, collab: 1 });
    expect(t.maxTotal).toBe(2);
  });

  it('groups a Monday-based week together', () => {
    // 2024-03-04 is a Monday; 2024-03-10 is the following Sunday.
    const t = buildTimeline(
      [make('a', '2024-03-04T00:00:00Z', 'solo'), make('b', '2024-03-10T00:00:00Z', 'solo')],
      'week',
    );
    expect(t.buckets).toHaveLength(1);
    expect(t.buckets[0].key).toBe('2024-03-04');
    expect(t.buckets[0].total).toBe(2);
  });

  it('starts a new week bucket on Monday', () => {
    const t = buildTimeline(
      [make('a', '2024-03-10T00:00:00Z', 'solo'), make('b', '2024-03-11T00:00:00Z', 'solo')],
      'week',
    );
    expect(t.buckets.map((b) => b.key)).toEqual(['2024-03-04', '2024-03-11']);
  });

  it('buckets by month with a YYYY-MM key', () => {
    const t = buildTimeline(
      [make('a', '2024-03-31T00:00:00Z', 'solo'), make('b', '2024-04-01T00:00:00Z', 'collab')],
      'month',
    );
    expect(t.buckets.map((b) => b.key)).toEqual(['2024-03', '2024-04']);
  });

  it('buckets by year with a YYYY key', () => {
    const t = buildTimeline(
      [make('a', '2023-12-31T23:00:00Z', 'solo'), make('b', '2024-01-01T00:00:00Z', 'collab')],
      'year',
    );
    expect(t.buckets.map((b) => b.key)).toEqual(['2023', '2024']);
  });

  it('keeps buckets sorted ascending and omits empty intervals', () => {
    const t = buildTimeline(
      [make('late', '2024-05-01T00:00:00Z', 'solo'), make('early', '2024-01-01T00:00:00Z', 'solo')],
      'month',
    );
    expect(t.buckets.map((b) => b.key)).toEqual(['2024-01', '2024-05']);
  });

  it('skips streams with an unparseable date', () => {
    const t = buildTimeline(
      [make('bad', 'not-a-date', 'solo'), make('ok', '2024-03-04T00:00:00Z', 'solo')],
      'day',
    );
    expect(t.buckets).toHaveLength(1);
    expect(t.buckets[0]).toMatchObject({ key: '2024-03-04', total: 1 });
  });

  it('returns an empty timeline for no streams', () => {
    const t = buildTimeline([], 'week');
    expect(t.buckets).toEqual([]);
    expect(t.maxTotal).toBe(0);
  });
});
