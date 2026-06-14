import { describe, expect, it } from 'vitest';

import { buildGrowthSeries, type GrowthSample } from './growth';

/** Terse sample builder. */
const s = (
  videoId: string,
  capturedAt: string,
  viewCount: number | null,
  likeCount: number | null = null,
  commentCount: number | null = null,
): GrowthSample => ({ videoId, capturedAt, viewCount, likeCount, commentCount });

describe('buildGrowthSeries', () => {
  it('returns an empty, non-aliased series for no samples', () => {
    const a = buildGrowthSeries([]);
    const b = buildGrowthSeries([]);
    expect(a.points).toEqual([]);
    expect(a.hasData).toBe(false);
    expect(a.videoCount).toBe(0);
    expect(a.latestViews).toBeNull();
    expect(a.points).not.toBe(b.points); // fresh instance each call
  });

  it('treats a single reading as not-enough-data (no degenerate line)', () => {
    const series = buildGrowthSeries([s('v1', '2024-03-01T06:00:00Z', 100)]);
    expect(series.points).toHaveLength(1);
    expect(series.hasData).toBe(false);
    expect(series.videoCount).toBe(1);
  });

  it('collapses multiple sweeps of the same UTC day to the latest reading', () => {
    const series = buildGrowthSeries([
      s('v1', '2024-03-01T00:00:00Z', 100),
      s('v1', '2024-03-01T18:00:00Z', 140), // later same day wins
      s('v1', '2024-03-02T06:00:00Z', 200),
    ]);
    expect(series.points.map((p) => p.date)).toEqual(['2024-03-01', '2024-03-02']);
    expect(series.points[0].views).toBe(140);
    expect(series.points[1].views).toBe(200);
    expect(series.hasData).toBe(true);
  });

  it('carries forward a plateaued video and sums across the catalogue', () => {
    // v1 captured on day 1 & 3; v2 only on day 2. On day 2 the aggregate must still
    // include v1's last-known value (carry-forward), and on day 3 still include v2's.
    const series = buildGrowthSeries([
      s('v1', '2024-03-01T06:00:00Z', 100),
      s('v2', '2024-03-02T06:00:00Z', 50),
      s('v1', '2024-03-03T06:00:00Z', 130),
    ]);
    const byDate = Object.fromEntries(series.points.map((p) => [p.date, p.views]));
    expect(byDate['2024-03-01']).toBe(100); // only v1 seen
    expect(byDate['2024-03-02']).toBe(150); // v1 (100, carried) + v2 (50)
    expect(byDate['2024-03-03']).toBe(180); // v1 (130) + v2 (50, carried)
    expect(series.videoCount).toBe(2);
    expect(series.viewsGained).toBe(80); // 180 − 100
  });

  it('keeps hidden counts null instead of coercing to 0, and breaks the line', () => {
    // likes always hidden → aggregate likes stays null (renders "—" / a gap).
    const series = buildGrowthSeries([
      s('v1', '2024-03-01T06:00:00Z', 100, null, 5),
      s('v1', '2024-03-02T06:00:00Z', 120, null, 7),
    ]);
    expect(series.points.every((p) => p.likes === null)).toBe(true);
    expect(series.points.map((p) => p.comments)).toEqual([5, 7]);
  });

  it('sums only the known likes when some videos hide them', () => {
    const series = buildGrowthSeries([
      s('v1', '2024-03-01T06:00:00Z', 100, 10),
      s('v2', '2024-03-01T06:00:00Z', 200, null), // v2 hides likes
    ]);
    // 1 point only → look at the aggregate directly via a 2-day series instead.
    const two = buildGrowthSeries([
      s('v1', '2024-03-01T06:00:00Z', 100, 10),
      s('v2', '2024-03-01T06:00:00Z', 200, null),
      s('v1', '2024-03-02T06:00:00Z', 110, 12),
      s('v2', '2024-03-02T06:00:00Z', 210, null),
    ]);
    expect(series.points).toHaveLength(1);
    expect(two.points.map((p) => p.likes)).toEqual([10, 12]); // v2's null ignored, v1 counted
    expect(two.points.map((p) => p.views)).toEqual([300, 320]);
  });

  it('computes view velocity as views/day over the window', () => {
    // +700 views across 7 days → 100 views/day at the windowed point.
    const series = buildGrowthSeries(
      [s('v1', '2024-03-01T06:00:00Z', 1000), s('v1', '2024-03-08T06:00:00Z', 1700)],
      { velocityWindowDays: 7 },
    );
    const last = series.points[series.points.length - 1];
    expect(last.viewVelocity).toBeCloseTo(100, 5);
    // The first point has no earlier reading inside the window → null velocity.
    expect(series.points[0].viewVelocity).toBeNull();
    expect(series.velocityWindowDays).toBe(7);
  });

  it('trims emitted points to the display window but still looks back past it', () => {
    const samples: GrowthSample[] = [];
    for (let d = 0; d <= 20; d += 1) {
      const day = String(d + 1).padStart(2, '0');
      samples.push(s('v1', `2024-03-${day}T06:00:00Z`, 1000 + d * 10));
    }
    const series = buildGrowthSeries(samples, { windowDays: 5, velocityWindowDays: 3 });
    // Only the last 6 days (latest − 5 … latest) are emitted.
    expect(series.points).toHaveLength(6);
    expect(series.points[0].date).toBe('2024-03-16');
    expect(series.points[series.points.length - 1].date).toBe('2024-03-21');
    // The window-edge point can still compute velocity from pre-window history.
    expect(series.points[0].viewVelocity).toBeCloseTo(10, 5); // +30 over 3 days
  });

  it('downsamples extremely long windows while keeping the last point', () => {
    const samples: GrowthSample[] = [];
    for (let d = 0; d < 50; d += 1) {
      const date = new Date(Date.UTC(2024, 0, 1) + d * 86_400_000).toISOString().slice(0, 10);
      samples.push(s('v1', `${date}T06:00:00Z`, 1000 + d));
    }
    const series = buildGrowthSeries(samples, { windowDays: 365, maxPoints: 10 });
    expect(series.points.length).toBeLessThanOrEqual(11);
    expect(series.points[series.points.length - 1].views).toBe(1049); // last kept
  });

  it('is deterministic regardless of input order', () => {
    const ordered = [
      s('v1', '2024-03-01T06:00:00Z', 100),
      s('v2', '2024-03-02T06:00:00Z', 50),
      s('v1', '2024-03-03T06:00:00Z', 130),
    ];
    const shuffled = [ordered[2], ordered[0], ordered[1]];
    expect(buildGrowthSeries(shuffled)).toEqual(buildGrowthSeries(ordered));
  });

  it('exposes provenance (latest capture time)', () => {
    const series = buildGrowthSeries([
      s('v1', '2024-03-01T06:00:00Z', 100),
      s('v1', '2024-03-02T12:30:00Z', 120),
    ]);
    expect(series.latestCapturedAt).toBe('2024-03-02T12:30:00Z');
  });
});
