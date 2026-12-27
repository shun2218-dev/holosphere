import { describe, expect, it } from 'vitest';

import { buildPredictions, type PredictionSample, type PredictionVideo } from './_prediction';

/**
 * Build a video from a list of daily view readings (one sample per day, starting 2026-06-01).
 * A `null` reading models a hidden/absent view count; the predictor must drop it, never read it
 * as 0. The exact dates don't matter (the module reads only the timestamps it is given), but the
 * one-day spacing keeps the slope arithmetic in the assertions easy to follow.
 */
function video(
  videoId: string,
  dailyViews: readonly (number | null)[],
  over: Partial<PredictionVideo> = {},
): PredictionVideo {
  const samples: PredictionSample[] = dailyViews.map((viewCount, day) => ({
    capturedAt: `2026-06-${String(day + 1).padStart(2, '0')}T00:00:00Z`,
    viewCount,
    likeCount: null,
    commentCount: null,
  }));
  return { videoId, talentId: 'pekora', title: `stream ${videoId}`, samples, ...over };
}

/** The single entry for `videoId`, or `undefined` when it was suppressed. */
function entryFor(payload: ReturnType<typeof buildPredictions>, videoId: string) {
  return payload.entries.find((e) => e.videoId === videoId);
}

// A perfectly linear climb of +20,000 views/day, ending at 900,000 (→ next milestone 1,000,000).
const HEALTHY = [800_000, 820_000, 840_000, 860_000, 880_000, 900_000];

describe('buildPredictions (Crystal Ball per-video milestone ETAs)', () => {
  it('returns an empty board for no videos', () => {
    const payload = buildPredictions([]);
    expect(payload.entries).toEqual([]);
    expect(payload.metric).toBe('predictions');
  });

  it('emits an honest day RANGE (never a single point) for healthy linear growth', () => {
    const payload = buildPredictions([video('healthy', HEALTHY)]);
    const entry = entryFor(payload, 'healthy');
    expect(entry).toBeDefined();
    if (!entry) return;
    expect(entry.currentViews).toBe(900_000);
    expect(entry.targetMilestone).toBe(1_000_000);
    expect(entry.viewsPerDay).toBe(20_000);
    expect(entry.progress).toBe(0.9);
    // +100k to go at 20k/day ≈ 5 days; the ±15% margin floor widens it to a 4–6 day band.
    expect(entry.etaDaysSoonest).toBe(4);
    expect(entry.etaDaysLatest).toBe(6);
    // The headline guardrail: the output is a real interval, not a false-precise exact day.
    expect(entry.etaDaysLatest).toBeGreaterThan(entry.etaDaysSoonest);
  });

  it('widens the band as the history gets noisier (same trend, more scatter)', () => {
    // Same fitted slope (20k/day) and same current (900k) as HEALTHY, but with symmetric scatter
    // on the interior samples — OLS leaves the slope unchanged while the residuals inflate the
    // slope's standard error, so the honest band must get wider.
    const noisy = [800_000, 795_000, 865_000, 885_000, 855_000, 900_000];
    const clean = entryFor(buildPredictions([video('clean', HEALTHY)]), 'clean');
    const rough = entryFor(buildPredictions([video('rough', noisy)]), 'rough');
    expect(clean).toBeDefined();
    expect(rough).toBeDefined();
    if (!clean || !rough) return;
    expect(rough.viewsPerDay).toBe(20_000); // identical central rate…
    const cleanWidth = clean.etaDaysLatest - clean.etaDaysSoonest;
    const roughWidth = rough.etaDaysLatest - rough.etaDaysSoonest;
    expect(roughWidth).toBeGreaterThan(cleanWidth); // …but a wider, more honest range
  });

  it('SUPPRESSES a flat plateau (zero slope → no countdown)', () => {
    const payload = buildPredictions([
      video('flat', [950_000, 950_000, 950_000, 950_000, 950_000]),
    ]);
    expect(entryFor(payload, 'flat')).toBeUndefined();
  });

  it('SUPPRESSES a barely-crawling video instead of showing "ETA: ~500 days"', () => {
    // +100 views/day toward 1M from ~950k → central ETA ≈ 495 days, far past the horizon. The
    // whole point of the honesty gate: no implausibly-distant countdown is ever shown.
    const crawl = [950_000, 950_100, 950_200, 950_300, 950_400, 950_500];
    const payload = buildPredictions([video('crawl', crawl)]);
    expect(entryFor(payload, 'crawl')).toBeUndefined();
  });

  it('SUPPRESSES a declining video (negative slope → no countdown)', () => {
    const decline = [900_000, 890_000, 880_000, 870_000, 860_000, 850_000];
    const payload = buildPredictions([video('decline', decline)]);
    expect(entryFor(payload, 'decline')).toBeUndefined();
  });

  it('SUPPRESSES a video too noisy to confirm it is even growing (band crosses zero)', () => {
    // Central slope +10k/day (clearly positive, within horizon) but enormous symmetric scatter, so
    // z·SE exceeds the slope itself → the confidence band reaches ≤ 0. We refuse to guess rather
    // than emit an unbounded upper edge — a distinct gate from the plateau / horizon ones.
    const turbulent = [550_000, 530_000, 600_000, 610_000, 560_000, 600_000];
    const payload = buildPredictions([video('turbulent', turbulent)]);
    expect(entryFor(payload, 'turbulent')).toBeUndefined();
  });

  it('gives a short range for a video right on the cusp of its milestone', () => {
    const cusp = [965_000, 970_000, 975_000, 980_000, 985_000, 990_000]; // +5k/day, at 990k → 1M
    const payload = buildPredictions([video('cusp', cusp)]);
    const entry = entryFor(payload, 'cusp');
    expect(entry).toBeDefined();
    if (!entry) return;
    expect(entry.targetMilestone).toBe(1_000_000);
    expect(entry.progress).toBe(0.99);
    expect(entry.etaDaysSoonest).toBe(1);
    expect(entry.etaDaysLatest).toBe(3);
  });

  it('SUPPRESSES a video with too few samples to fit a trend honestly', () => {
    // 3 samples (< MIN_SAMPLES) climbing fast — a slope needs residual degrees of freedom.
    const payload = buildPredictions([video('thin', [800_000, 850_000, 900_000])]);
    expect(entryFor(payload, 'thin')).toBeUndefined();
  });

  it('drops hidden (null) view readings but still predicts when ≥ MIN_SAMPLES survive', () => {
    // 5 readings, one hidden → 4 usable points on the same +20k/day line ending at 900k.
    const payload = buildPredictions([
      video('partial', [820_000, 840_000, null, 880_000, 900_000]),
    ]);
    const entry = entryFor(payload, 'partial');
    expect(entry).toBeDefined();
    expect(entry?.currentViews).toBe(900_000); // never coerces the null to 0
    expect(entry?.targetMilestone).toBe(1_000_000);
  });

  it('SUPPRESSES when the newest reading is hidden: the last count is no longer now', () => {
    const payload = buildPredictions([
      video('hidden-now', [840_000, 860_000, 880_000, 900_000, null]),
    ]);
    expect(entryFor(payload, 'hidden-now')).toBeUndefined();
  });

  it('SUPPRESSES when hidden readings drop the usable count below MIN_SAMPLES', () => {
    const payload = buildPredictions([
      video('mostly-hidden', [800_000, null, null, null, 880_000, 900_000]),
    ]);
    expect(entryFor(payload, 'mostly-hidden')).toBeUndefined();
  });

  it('drops unparseable timestamps from the fit (NULL-safe on time too)', () => {
    const samples: PredictionSample[] = [
      { capturedAt: 'not-a-date', viewCount: 500_000, likeCount: null, commentCount: null },
      ...HEALTHY.map((viewCount, day) => ({
        capturedAt: `2026-06-${String(day + 1).padStart(2, '0')}T00:00:00Z`,
        viewCount,
        likeCount: null,
        commentCount: null,
      })),
    ];
    const payload = buildPredictions([
      { videoId: 'baddate', talentId: 'pekora', title: 'bad date', samples },
    ]);
    // The bogus row is dropped; the remaining 6 clean points still yield the 4–6 day band.
    const entry = entryFor(payload, 'baddate');
    expect(entry?.etaDaysSoonest).toBe(4);
    expect(entry?.etaDaysLatest).toBe(6);
  });

  /** A steady climb of `perDay` views a day, ending at `current`. */
  const climbTo = (current: number, perDay: number) =>
    [5, 4, 3, 2, 1, 0].map((daysAgo) => current - daysAgo * perDay);

  it.each([
    [500_000, 1_000_000],
    [999_999, 1_000_000],
    [1_000_000, 2_000_000],
    [9_999_999, 10_000_000],
    [10_000_000, 20_000_000],
    [100_000_000, 150_000_000],
    [150_500_000, 200_000_000],
    [200_000_000, 250_000_000],
    [100_000_000_000, 100_050_000_000],
  ])('uses the shared milestones, with no top (#538): %i heads for %i', (current, target) => {
    const perDay = Math.ceil((target - current) / 10);
    const payload = buildPredictions([video('climb', climbTo(current, perDay))]);
    expect(entryFor(payload, 'climb')?.targetMilestone).toBe(target);
  });

  it('still suppresses a huge video whose next milestone is past the horizon', () => {
    // 4,950万 left at 10万 a day is ~495 days.
    const payload = buildPredictions([video('mega', climbTo(150_500_000, 100_000))]);
    expect(entryFor(payload, 'mega')).toBeUndefined();
  });

  it('SUPPRESSES a video whose samples all share one timestamp (no time spread)', () => {
    const samples: PredictionSample[] = [800_000, 820_000, 840_000, 860_000].map((viewCount) => ({
      capturedAt: '2026-06-01T00:00:00Z',
      viewCount,
      likeCount: null,
      commentCount: null,
    }));
    const payload = buildPredictions([
      { videoId: 'frozen', talentId: 'pekora', title: 'frozen clock', samples },
    ]);
    expect(entryFor(payload, 'frozen')).toBeUndefined();
  });

  it('orders the board by soonest expected crossing first', () => {
    const fast = video('fast', HEALTHY); // ≈ 5 days
    const slow = video('slow', [890_000, 892_000, 894_000, 896_000, 898_000, 900_000]); // ≈ 50 days
    const payload = buildPredictions([slow, fast]);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['fast', 'slow']);
  });

  it('caps the board at topN, keeping the soonest', () => {
    const videos = [
      video('a', HEALTHY), // ≈ 5 days
      video('b', [965_000, 970_000, 975_000, 980_000, 985_000, 990_000]), // ≈ 2 days
      video('c', [890_000, 892_000, 894_000, 896_000, 898_000, 900_000]), // ≈ 50 days
    ];
    const payload = buildPredictions(videos, { topN: 2 });
    expect(payload.entries).toHaveLength(2);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['b', 'a']); // the two soonest, in order
  });

  it.each([
    [90_000, 1_000], // heads for 10万
    [100_000, 40_000], // heads for 50万
    [499_999, 10_000], // heads for 50万
  ])('leaves out a video heading for less than 100万 (#542): %i', (current, perDay) => {
    expect(buildPredictions([video('small', climbTo(current, perDay))]).entries).toEqual([]);
  });

  it('fills the board after leaving the small milestones out, soonest first (#542)', () => {
    // 12 that reach 50万 within a day, and 14 that reach 100万 in about 2, 3, 4… days.
    const small = Array.from({ length: 12 }, (_, i) =>
      video(`small-${i}`, climbTo(495_000, 10_000)),
    );
    const large = Array.from({ length: 14 }, (_, i) =>
      video(`large-${i}`, climbTo(1_000_000 - (i + 2) * 10_000, 10_000)),
    );
    const { entries } = buildPredictions([...small, ...large]);
    expect(entries.map((e) => e.videoId)).toEqual(
      Array.from({ length: 12 }, (_, i) => `large-${i}`),
    );
  });

  it('keeps a short board short when few videos qualify (#542)', () => {
    const { entries } = buildPredictions([
      video('small', climbTo(495_000, 10_000)),
      video('large', climbTo(950_000, 10_000)),
    ]);
    expect(entries.map((e) => e.videoId)).toEqual(['large']);
  });

  it('restates its basis + honesty provenance in the payload', () => {
    const payload = buildPredictions([video('healthy', HEALTHY)]);
    expect(payload.basis).toContain('confidence_band');
    expect(payload.maxHorizonDays).toBe(180);
    expect(payload.confidenceZ).toBe(1.645);
    expect(payload.topN).toBe(12);
  });
});
