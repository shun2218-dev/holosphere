import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../talent/talent-theme';
import type { Stream } from '../types';
import {
  buildCategoryTrends,
  CATEGORY_GROUP_COLORS,
  CATEGORY_GROUPS,
  type CategoryGroup,
  type CategoryTrends,
  emptyCategoryTrends,
  GROUP_OUTLINE,
  GROUP_SEPARATOR,
  groupCategoryTrends,
  primaryCategory,
  REST_CATEGORIES,
} from './category-trends';
import { STREAM_CATEGORIES } from './tags';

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

describe('groupCategoryTrends', () => {
  const sum = (values: Record<string, number>) => Object.values(values).reduce((a, b) => a + b, 0);

  it('puts every category in exactly one group, and keeps every total', () => {
    // A different number of streams and minutes each, so no mix-up cancels out.
    const streams = STREAM_CATEGORIES.flatMap((category, index) =>
      Array.from({ length: 2 ** index }, (_, n) =>
        make(`${category}${n}`, `2024-0${1 + (n % 2)}-04T00:00:00Z`, [category], index + 1),
      ),
    );
    const before = buildCategoryTrends(streams, 'month');
    const copy = structuredClone(before);
    const after = groupCategoryTrends(before);

    expect(after.categories).toEqual(['game', 'chatting', 'singing_stream', 'shorts', 'rest']);
    expect(REST_CATEGORIES).toEqual(['cover', 'original', 'dance', '3d', 'asmr', 'other']);
    for (const [index, bucket] of after.buckets.entries()) {
      const { key, total, totalMinutes, counts, minutes } = before.buckets[index];
      expect(bucket).toMatchObject({ key, total, totalMinutes });
      for (const [grouped, original] of [
        [bucket.counts, counts],
        [bucket.minutes, minutes],
      ] as const) {
        for (const named of ['game', 'chatting', 'singing_stream', 'shorts'] as const) {
          expect(grouped[named]).toBe(original[named]);
        }
        expect(grouped.rest).toBe(REST_CATEGORIES.reduce((all, c) => all + original[c], 0));
      }
      expect(sum(bucket.counts)).toBe(total);
      expect(sum(bucket.minutes)).toBe(totalMinutes);
    }
    expect(after.maxTotalStreams).toBe(before.maxTotalStreams);
    expect(after.maxTotalMinutes).toBe(before.maxTotalMinutes);
    // The stored snapshot is cached, so it mustn't change.
    expect(before).toEqual(copy);
  });

  it('leaves out groups without any streams', () => {
    const categories = (tags: string[]) =>
      groupCategoryTrends(
        buildCategoryTrends(
          tags.map((tag) => make(tag, '2024-03-04T00:00:00Z', [tag])),
          'month',
        ),
      ).categories;
    expect(categories(['shorts', 'game'])).toEqual(['game', 'shorts']);
    expect(categories(['asmr'])).toEqual(['rest']);
    expect(groupCategoryTrends(emptyCategoryTrends('month')).categories).toEqual([]);
  });

  it('copes with an older snapshot that lacks a category, or has another one', () => {
    const trends = buildCategoryTrends([make('a', '2024-03-04T00:00:00Z', ['game'])], 'month');
    const [bucket] = trends.buckets;
    const stored = {
      ...trends,
      buckets: [{ ...bucket, total: 3, counts: { game: 1, retired: 2 } }],
    } as unknown as CategoryTrends;
    expect(groupCategoryTrends(stored).buckets[0].counts).toEqual({
      game: 1,
      chatting: 0,
      singing_stream: 0,
      shorts: 0,
      rest: 2,
    });
  });
});

describe('the colours of the groups', () => {
  const ratio = (group: CategoryGroup, other: string) =>
    contrastRatio(CATEGORY_GROUP_COLORS[group], other);

  it('keeps the approved colours', () => {
    expect(CATEGORY_GROUP_COLORS).toEqual({
      game: '#8fe3ff',
      chatting: '#4fa3d9',
      singing_stream: '#c9b6ff',
      shorts: '#6e6bd6',
      rest: '#3a4766',
    });
  });

  // Any band can lie on any lower one, because the ones between can be empty.
  const pairs = CATEGORY_GROUPS.flatMap((upper, index) =>
    CATEGORY_GROUPS.slice(0, index).map((lower) => [lower, upper] as const),
  );
  it.each(pairs)('shows the line between %s and %s on at least one side', (lower, upper) => {
    // The two fills are always different, and the line is 3:1 against one of them.
    expect(
      Math.max(ratio(lower, GROUP_SEPARATOR), ratio(upper, GROUP_SEPARATOR)),
    ).toBeGreaterThanOrEqual(3);
  });

  it('needs no outline on any group except rest', () => {
    for (const group of CATEGORY_GROUPS) {
      const enough = ratio(group, GROUP_SEPARATOR) >= 3;
      expect(enough, group).toBe(group !== 'rest');
    }
  });

  it('shows the outline of rest on both sides, and over a grid line', () => {
    expect(ratio('rest', GROUP_OUTLINE)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(GROUP_OUTLINE, GROUP_SEPARATOR)).toBeGreaterThanOrEqual(3);
    // 16% white (`--color-line`) on the page.
    expect(contrastRatio(GROUP_OUTLINE, '#323849')).toBeGreaterThanOrEqual(3);
  });
});
