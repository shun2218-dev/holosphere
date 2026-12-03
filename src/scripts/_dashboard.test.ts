import { describe, expect, it } from 'vitest';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildBranchMatrixByYear } from '@/domain/branch/branch-matrix';
import { buildCollabShare } from '@/domain/collab/collab-share';
import { buildCategoryTrends } from '@/domain/tag/category-trends';
import { airtimeLeaderboardFromTotals, buildAirtimeLeaderboard } from '@/domain/talent/leaderboard';
import type { Stream } from '@/domain/types';

import {
  accumulateAirtime,
  accumulateBranchMatrix,
  accumulateCategoryTrends,
  createAirtimeAccumulator,
  createBranchMatrixAccumulator,
  createCategoryTrendsAccumulator,
  type DashboardStream,
  finalizeAirtime,
  finalizeBranchMatrix,
  finalizeCategoryTrends,
} from './_dashboard';

const { talents, streams } = HOLOLIVE_DATASET;

/** The nightly scan's row shape for a fixture stream (what `scanStreams` selects). */
const asScanned = (stream: Stream): DashboardStream => ({
  hostId: stream.hostId,
  startedAt: new Date(stream.startedAt),
  durationMin: stream.durationMin,
  kind: stream.kind,
  tags: stream.tags,
  participantIds: stream.participantIds,
});

const foldTrends = (rows: readonly Stream[], granularity: 'week' | 'month' | 'year') => {
  const acc = createCategoryTrendsAccumulator(granularity);
  for (const stream of rows) accumulateCategoryTrends(acc, asScanned(stream));
  return finalizeCategoryTrends(acc);
};

const foldMatrix = (rows: readonly Stream[]) => {
  const acc = createBranchMatrixAccumulator(talents);
  for (const stream of rows) accumulateBranchMatrix(acc, asScanned(stream));
  return finalizeBranchMatrix(acc);
};

const foldAirtime = (rows: readonly Stream[]) => {
  const acc = createAirtimeAccumulator();
  for (const stream of rows) accumulateAirtime(acc, asScanned(stream));
  return finalizeAirtime(acc);
};

/**
 * These are equivalence tests, not behavior tests: the nightly accumulators exist only to
 * produce, incrementally, exactly what the request-time builders produced in one pass. If
 * a builder changes and its accumulator does not, the dashboard's numbers would move
 * silently — so the assertion is `toEqual` against the builder itself, over the same data.
 */
describe('category trends accumulator', () => {
  for (const granularity of ['week', 'month', 'year'] as const) {
    it(`matches buildCategoryTrends at ${granularity} granularity`, () => {
      expect(foldTrends(streams, granularity)).toEqual(buildCategoryTrends(streams, granularity));
    });
  }

  it('matches on an empty dataset', () => {
    expect(foldTrends([], 'month')).toEqual(buildCategoryTrends([], 'month'));
  });

  it('skips a stream with an unparseable start, exactly as the builder does', () => {
    const broken: Stream = { ...streams[0], startedAt: 'not-a-date' };
    expect(foldTrends([broken, streams[1]], 'month')).toEqual(
      buildCategoryTrends([broken, streams[1]], 'month'),
    );
  });

  it('clamps a negative duration to zero rather than subtracting airtime', () => {
    const negative: Stream = { ...streams[0], durationMin: -120 };
    const trends = foldTrends([negative], 'month');
    expect(trends.buckets[0].totalMinutes).toBe(0);
    expect(trends).toEqual(buildCategoryTrends([negative], 'month'));
  });
});

describe('branch matrix accumulator', () => {
  it('matches buildBranchMatrixByYear over the fixture dataset', () => {
    expect(foldMatrix(streams)).toEqual(buildBranchMatrixByYear(talents, streams));
  });

  it('matches on an empty dataset', () => {
    expect(foldMatrix([])).toEqual(buildBranchMatrixByYear(talents, []));
  });

  it('matches when no stream is a collab (a measured zero)', () => {
    const solo = streams.filter((stream) => stream.kind === 'solo');
    expect(foldMatrix(solo)).toEqual(buildBranchMatrixByYear(talents, solo));
  });

  it('ignores participant ids that are not on the roster, like the builder', () => {
    const collab = streams.find((stream) => stream.kind === 'collab');
    if (!collab) throw new Error('fixture has no collab stream');
    const dirty: Stream = { ...collab, participantIds: [...collab.participantIds, 'ghost-talent'] };
    expect(foldMatrix([dirty])).toEqual(buildBranchMatrixByYear(talents, [dirty]));
  });

  it('puts a stream in its Japan year, like the builder and the share of collabs (#418)', () => {
    const collab = streams.find((stream) => stream.kind === 'collab');
    if (!collab) throw new Error('fixture has no collab stream');
    // 2025-01-01 01:00 in Japan: 2024 in UTC.
    const newYear: Stream = { ...collab, startedAt: '2024-12-31T16:00:00Z' };
    const folded = foldMatrix([newYear]);
    expect(folded.years).toEqual([2025]);
    expect(folded).toEqual(buildBranchMatrixByYear(talents, [newYear]));
    expect(buildCollabShare([newYear]).years.map((year) => year.year)).toEqual([2025]);
  });

  it('still matches the builder with the fixture moved to New Year’s Eve, UTC', () => {
    // Every stream at 15:00–23:59 UTC on 31 December: the next year in Japan.
    const shifted = streams.map((stream, index) => ({
      ...stream,
      startedAt: `${2020 + (index % 6)}-12-31T${String(15 + (index % 9)).padStart(2, '0')}:30:00Z`,
    }));
    expect(foldMatrix(shifted)).toEqual(buildBranchMatrixByYear(talents, shifted));
    expect(foldMatrix(shifted).years).toEqual([2021, 2022, 2023, 2024, 2025, 2026]);
  });

  it('counts a duplicated participant once, like the builder', () => {
    const collab = streams.find((stream) => stream.kind === 'collab');
    if (!collab) throw new Error('fixture has no collab stream');
    const duplicated: Stream = {
      ...collab,
      participantIds: [...collab.participantIds, collab.participantIds[0]],
    };
    expect(foldMatrix([duplicated])).toEqual(buildBranchMatrixByYear(talents, [duplicated]));
  });
});

describe('airtime accumulator', () => {
  it('matches buildAirtimeLeaderboard once ranked against the roster', () => {
    expect(airtimeLeaderboardFromTotals(talents, foldAirtime(streams))).toEqual(
      buildAirtimeLeaderboard(talents, streams),
    );
  });

  it('matches on an empty dataset', () => {
    expect(airtimeLeaderboardFromTotals(talents, foldAirtime([]))).toEqual(
      buildAirtimeLeaderboard(talents, []),
    );
  });

  it('honors the limit option identically', () => {
    expect(airtimeLeaderboardFromTotals(talents, foldAirtime(streams), { limit: 3 })).toEqual(
      buildAirtimeLeaderboard(talents, streams, { limit: 3 }),
    );
  });

  it('stores ids and totals only — never a name, color, or generation', () => {
    for (const entry of foldAirtime(streams)) {
      expect(Object.keys(entry).sort()).toEqual(['liveMinutes', 'streamCount', 'talentId']);
    }
  });

  it('drops totals whose talent has left the roster', () => {
    const totals = [
      ...foldAirtime(streams),
      { talentId: 'ghost', streamCount: 99, liveMinutes: 1e6 },
    ];
    const ranked = airtimeLeaderboardFromTotals(talents, totals);
    expect(ranked.some((entry) => entry.talentId === 'ghost')).toBe(false);
    expect(ranked).toEqual(buildAirtimeLeaderboard(talents, streams));
  });

  it('is deterministic: re-running the fold yields an identical payload', () => {
    expect(foldAirtime(streams)).toEqual(foldAirtime(streams));
  });
});
