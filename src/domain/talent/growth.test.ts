import { describe, expect, it } from 'vitest';

import { buildGrowthSeries, type GrowthSample, shouldStoreGrowth } from './growth';
import { buildViewGains } from './weekly-views';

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

/** `YYYY-MM-DD` of the day `offset` days after `start`. */
const dayAfter = (start: string, offset: number) =>
  new Date(Date.parse(`${start}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

/** One reading a day at 06:00 UTC, for `days` days from `start`, of `views(day)`. */
const dailySamples = (
  videoId: string,
  start: string,
  days: number,
  views: (day: number) => number,
  from = 0,
): GrowthSample[] =>
  Array.from({ length: days - from }, (_, i) =>
    s(videoId, `${dayAfter(start, from + i)}T06:00:00Z`, views(from + i)),
  );

/** Every day from `start` for `days` days. */
const daysFrom = (start: string, days: number) =>
  Array.from({ length: days }, (_, i) => dayAfter(start, i));

describe('buildGrowthSeries — late first readings (#393)', () => {
  const START = '2026-09-01';

  it('does not count an old video read for the first time partway through as growth', () => {
    // v1 gains 100 a day from day 0. v2, published years ago with 1,000,000 views, is
    // read from day 20 on (late ingest or catch-up) and gains 50 a day from there.
    const samples = [
      ...dailySamples('v1', START, 29, (d) => 10_000 + d * 100),
      ...dailySamples('v2', START, 29, (d) => 1_000_000 + (d - 20) * 50, 20),
    ];
    const publishedAt = new Map([
      ['v1', '2026-01-10T12:00:00Z'],
      ['v2', '2023-05-01T12:00:00Z'],
    ]);

    const series = buildGrowthSeries(samples, { publishedAt });
    const views = series.points.map((p) => p.views);

    // Day to day the total only moves by what the videos really gained.
    const steps = views.slice(1).map((v, i) => (v ?? 0) - (views[i] ?? 0));
    expect(steps.slice(0, 20)).toEqual(Array(20).fill(100));
    expect(steps.slice(20)).toEqual(Array(8).fill(150));
    // The old video's count is in the total from the first day, so the latest total is
    // still the real catalogue total.
    expect(series.points[0].views).toBe(1_010_000);
    expect(series.latestViews).toBe(10_000 + 28 * 100 + 1_000_000 + 8 * 50);
    expect(series.viewsGained).toBe(28 * 100 + 8 * 50);
    // Weeks end on day 28; v2 adds its 50 a day from day 20 on.
    expect(buildViewGains(series.points)?.weeks.map((w) => w.views)).toEqual([
      700, 700, 750, 1_050,
    ]);
  });

  it("keeps the gain between an old video's first two readings on its first day", () => {
    // v2 (old) is first read on day 5 at 06:00 with 10,000 views and at 18:00 with 10,600.
    // The day keeps the evening reading, but the days before stand for the morning one,
    // so the 600 views gained that day count.
    const samples = [
      ...dailySamples('v1', START, 8, (d) => 1_000 + d * 10),
      s('v2', `${dayAfter(START, 5)}T06:00:00Z`, 10_000),
      s('v2', `${dayAfter(START, 5)}T18:00:00Z`, 10_600),
      s('v2', `${dayAfter(START, 6)}T18:00:00Z`, 10_700),
      s('v2', `${dayAfter(START, 7)}T18:00:00Z`, 10_800),
    ];
    const series = buildGrowthSeries(samples, {
      publishedAt: new Map([
        ['v1', START],
        ['v2', '2023-05-01T12:00:00Z'],
      ]),
    });
    const views = series.points.map((p) => p.views);
    const steps = views.slice(1).map((v, i) => (v ?? 0) - (views[i] ?? 0));
    expect(steps).toEqual([10, 10, 10, 10, 610, 110, 110]);
  });

  it('still jumps without publish times (the music boards keep the old behaviour)', () => {
    const samples = [
      ...dailySamples('v1', START, 10, (d) => 10_000 + d * 100),
      ...dailySamples('v2', START, 10, () => 1_000_000, 5),
    ];
    const series = buildGrowthSeries(samples);
    expect(series.points[5].views! - series.points[4].views!).toBe(1_000_100);
  });

  it('treats a video with no publish time as old', () => {
    const samples = [
      ...dailySamples('v1', START, 10, (d) => 10_000 + d * 100),
      ...dailySamples('v2', START, 10, () => 1_000_000, 5),
    ];
    const series = buildGrowthSeries(samples, {
      publishedAt: new Map([['v1', START]]),
    });
    expect(series.viewsGained).toBe(900);
  });

  it('counts a video published inside the series from zero, on its publish day', () => {
    // v2 goes up on day 10 and is first read on day 12 with 30,000 views: all of them
    // were gained after it went up, so they are growth, on day 10.
    const samples = [
      ...dailySamples('v1', START, 21, (d) => 10_000 + d * 100),
      ...dailySamples('v2', START, 21, (d) => 30_000 + (d - 12) * 1_000, 12),
    ];
    const publishedAt = new Map([
      ['v1', '2026-01-10T12:00:00Z'],
      ['v2', `${dayAfter(START, 10)}T11:00:00Z`],
    ]);

    const series = buildGrowthSeries(samples, { publishedAt });
    const byDate = Object.fromEntries(series.points.map((p) => [p.date, p.views]));

    expect(byDate[dayAfter(START, 9)]).toBe(10_900); // v2 not up yet
    expect(byDate[dayAfter(START, 10)]).toBe(11_000 + 30_000); // its first count, on its day
    expect(byDate[dayAfter(START, 11)]).toBe(11_100 + 30_000);
    expect(byDate[dayAfter(START, 12)]).toBe(11_200 + 30_000);
    expect(byDate[dayAfter(START, 13)]).toBe(11_300 + 31_000);
    // Every view the new video has is counted as growth.
    expect(series.viewsGained).toBe(20 * 100 + 30_000 + 8 * 1_000);
  });

  it('treats a video with an unparseable publish time as old', () => {
    const samples = [
      ...dailySamples('v1', START, 10, (d) => 10_000 + d * 100),
      ...dailySamples('v2', START, 10, () => 1_000_000, 5),
    ];
    const publishedAt = new Map([
      ['v1', START],
      ['v2', 'not a date'],
    ]);
    expect(buildGrowthSeries(samples, { publishedAt }).viewsGained).toBe(900);
  });

  it('carries likes and comments back the same way, each from when it is first known', () => {
    // v2 is old and read from day 2; its likes are hidden on its first reading and
    // known from day 3; its comments are always hidden.
    const samples = [
      s('v1', `${START}T06:00:00Z`, 100, 10, 1),
      s('v1', `${dayAfter(START, 4)}T06:00:00Z`, 140, 14, 5),
      s('v2', `${dayAfter(START, 2)}T06:00:00Z`, 5_000, null, null),
      s('v2', `${dayAfter(START, 3)}T06:00:00Z`, 5_010, 300, null),
    ];
    const series = buildGrowthSeries(samples, {
      publishedAt: new Map([
        ['v1', '2025-01-01T00:00:00Z'],
        ['v2', '2024-01-01T00:00:00Z'],
      ]),
    });
    expect(series.points.map((p) => [p.views, p.likes, p.comments])).toEqual([
      [5_100, 310, 1],
      [5_100, 310, 1],
      [5_110, 310, 1],
      [5_150, 314, 5],
    ]);
  });

  it('counts a video published and read on the same day from zero', () => {
    const samples = [
      ...dailySamples('v1', START, 5, (d) => 10_000 + d * 100),
      ...dailySamples('v2', START, 5, (d) => (d - 2) * 5_000 + 2_000, 2),
    ];
    const publishedAt = new Map([
      ['v1', '2026-01-10T12:00:00Z'],
      ['v2', `${dayAfter(START, 2)}T03:00:00Z`],
    ]);
    const series = buildGrowthSeries(samples, { publishedAt });
    expect(series.points.map((p) => p.views)).toEqual([
      10_000,
      10_100,
      10_200 + 2_000,
      10_300 + 7_000,
      10_400 + 12_000,
    ]);
  });

  it('keeps every reading in the window when the per-video row cap would cut inside it', () => {
    // 151 days. v1 gains 10 a day; v2 changes on all 4 sweeps a day (+25 each, 100 a day),
    // so its newest 200 rows reach back only 50 days, inside the 90-day window.
    const DAYS = 151;
    const v1 = dailySamples('v1', START, DAYS, (d) => 50_000 + d * 10);
    const v2All: GrowthSample[] = [];
    for (let d = 0; d < DAYS; d += 1) {
      for (const hour of ['00', '06', '12', '18']) {
        v2All.push(s('v2', `${dayAfter(START, d)}T${hour}:00:00Z`, 2_000_000 + v2All.length * 25));
      }
    }
    const publishedAt = new Map([
      ['v1', '2025-01-01T00:00:00Z'],
      ['v2', '2025-02-01T00:00:00Z'],
    ]);
    // What the job's query keeps of one video: its newest 200 rows, every row in the last
    // 120 days, and the last row before them.
    const sinceDay = dayAfter(START, DAYS - 1 - 120);
    const asTheJobReads = (rows: GrowthSample[]) => {
      const lastBefore = rows.findLast((r) => r.capturedAt.slice(0, 10) < sinceDay);
      return rows.filter(
        (r, i) =>
          i >= rows.length - 200 || r.capturedAt.slice(0, 10) >= sinceDay || r === lastBefore,
      );
    };

    const series = buildGrowthSeries([...asTheJobReads(v1), ...asTheJobReads(v2All)], {
      publishedAt,
    });
    // The window is days 60–150: v1's 900 and v2's 9,000, nothing lost and no jump.
    expect(series.points[0].date).toBe(dayAfter(START, 60));
    expect(series.viewsGained).toBe(90 * 10 + 90 * 100);
    expect(buildViewGains(series.points)?.total).toBe(9_900);

    // The cap alone (the old query) kept v2 only from day 101: its first kept reading was
    // carried back over days 60–100, and 41 days of its gain were lost. (Day 101's own
    // gain after its first kept reading, 00:00 → 18:00, still counts: +75.)
    const capped = buildGrowthSeries([...v1, ...v2All.slice(-200)], { publishedAt });
    expect(capped.viewsGained).toBe(90 * 10 + 49 * 100 + 75);
  });
});

describe('buildGrowthSeries — measured days (#393)', () => {
  const START = '2026-09-01';

  it('gives a quiet channel measured every day a point every day', () => {
    // One video that changed on day 0 and day 20 only; the sweep ran every day.
    const samples = [
      s('v1', `${START}T06:00:00Z`, 5_000),
      s('v1', `${dayAfter(START, 20)}T06:00:00Z`, 5_070),
    ];

    const unmeasured = buildGrowthSeries(samples);
    expect(unmeasured.points).toHaveLength(2);
    // Without the sweep days every week reads as 記録なし…
    expect(buildViewGains(unmeasured.points)?.weeks.map((w) => w.views)).toEqual([null, null]);

    // …with them, every day is a reading, and the gain lands on the week it happened.
    const series = buildGrowthSeries(samples, {
      sweepDays: daysFrom(START, 29),
    });
    expect(series.points).toHaveLength(29);
    expect(series.points.at(-1)).toMatchObject({
      date: dayAfter(START, 28),
      views: 5_070,
    });
    expect(buildViewGains(series.points)?.weeks.map((w) => w.views)).toEqual([0, 0, 70, 0]);
  });

  it('still shows a real sweep gap as 記録なし', () => {
    // The sweep ran every day except days 8–19; the video changed on days 0, 20 and 28.
    const sweepDays = daysFrom(START, 29).filter((_, d) => d < 8 || d > 19);
    const samples = [
      s('v1', `${START}T06:00:00Z`, 5_000),
      s('v1', `${dayAfter(START, 20)}T06:00:00Z`, 6_000),
      s('v1', `${dayAfter(START, 28)}T06:00:00Z`, 6_100),
    ];

    const series = buildGrowthSeries(samples, { sweepDays });
    expect(series.points.map((p) => p.date)).not.toContain(dayAfter(START, 10));
    // Weeks end on day 28: (0,7], (7,14], (14,21], (21,28].
    expect(buildViewGains(series.points)?.weeks.map((w) => w.views)).toEqual([0, null, null, 100]);
  });

  it('gives a lone reading followed by quiet sweep days a gain of 0, not the empty state', () => {
    const series = buildGrowthSeries([s('v1', `${START}T06:00:00Z`, 100)], {
      sweepDays: daysFrom(START, 3),
    });
    expect(series.hasData).toBe(true);
    expect(series.points.map((p) => p.views)).toEqual([100, 100, 100]);
    expect(series.viewsGained).toBe(0);
  });

  it('adds no point after the day their videos were last measured', () => {
    // Today's sweep has started (some video has a row today) but has not read these
    // videos yet: today must not be a flat point that hides today's gain.
    const samples = dailySamples('v1', START, 15, (d) => 1_000 + d * 70);
    const series = buildGrowthSeries(samples, {
      sweepDays: daysFrom(START, 16),
      measuredAt: `${dayAfter(START, 14)}T00:05:00Z`,
    });
    expect(series.points.at(-1)).toMatchObject({ date: dayAfter(START, 14), views: 1_980 });
    expect(buildViewGains(series.points)?.weeks.map((w) => w.views)).toEqual([490, 490]);
  });

  it('works with publish times and sweep days together, as the job calls it', () => {
    // The sweep ran every day except days 15–19. An old quiet video changed only on
    // day 0; an old video is read from day 9 (+10 a day); a new video went up on day 16,
    // inside the gap, and is first read on day 20.
    const inGap = (d: number) => d >= 15 && d <= 19;
    const sweepDays = daysFrom(START, 29).filter((_, d) => !inGap(d));
    const samples = [
      s('quiet', `${START}T06:00:00Z`, 50_000),
      ...dailySamples('late', START, 29, (d) => 800_000 + (d - 9) * 10, 9).filter(
        (_, i) => !inGap(9 + i),
      ),
      s('new', `${dayAfter(START, 20)}T06:00:00Z`, 9_000),
      s('new', `${dayAfter(START, 27)}T06:00:00Z`, 9_700),
    ];
    const series = buildGrowthSeries(samples, {
      publishedAt: new Map([
        ['quiet', '2020-01-01T00:00:00Z'],
        ['late', '2021-01-01T00:00:00Z'],
        ['new', `${dayAfter(START, 16)}T10:00:00Z`],
      ]),
      sweepDays,
      measuredAt: `${dayAfter(START, 28)}T00:05:00Z`,
    });

    // A point every sweep day, and none in the gap.
    expect(series.points.map((p) => p.date)).toEqual(sweepDays);
    // Weeks end on day 28: (0,7], (7,14], (14,21], (21,28]. The late video adds only
    // its 10 a day from day 9; the new one's first 9,000 land in the week it went up.
    // (A gap inside a week whose two ends were measured is not marked yet: that is a
    // separate point in #393's comments.)
    expect(buildViewGains(series.points)?.weeks.map((w) => w.views)).toEqual([
      0,
      50,
      9_000 + 70,
      700 + 70,
    ]);
    // Everything the new video has is in the total; nothing of the two old ones' counts.
    expect(series.viewsGained).toBe(9_700 + 190);
  });

  it('adds no points before the first reading', () => {
    const series = buildGrowthSeries(
      [
        s('v1', `${dayAfter(START, 5)}T06:00:00Z`, 100),
        s('v1', `${dayAfter(START, 6)}T06:00:00Z`, 110),
      ],
      { sweepDays: [...daysFrom(START, 8), 'not-a-day'] },
    );
    expect(series.points.map((p) => p.date)).toEqual([
      dayAfter(START, 5),
      dayAfter(START, 6),
      dayAfter(START, 7),
    ]);
    expect(series.points.at(-1)?.views).toBe(110);
  });

  it('keeps when they were measured with fewer than two points, and is stored then', () => {
    const one = buildGrowthSeries([s('v1', '2026-12-02T00:05:00Z', 100)], {
      measuredAt: '2026-12-02T00:05:00Z',
    });
    expect(one.hasData).toBe(false);
    // One total says nothing about growth: no gain, not 0.
    expect(one.viewsGained).toBeNull();
    expect(one.measuredAt).toBe('2026-12-02T00:05:00Z');
    expect(shouldStoreGrowth(one)).toBe(true);
    // The gain stays empty.
    expect(buildViewGains(one.points)).toBeNull();

    const none = buildGrowthSeries([], { measuredAt: '2026-12-02T00:05:00Z' });
    expect(none.measuredAt).toBe('2026-12-02T00:05:00Z');
    expect(shouldStoreGrowth(none)).toBe(true);
    // Never measured and nothing to draw: no row.
    expect(shouldStoreGrowth(buildGrowthSeries([]))).toBe(false);
  });

  it('reports when the videos were last measured, changed or not', () => {
    const samples = [s('v1', '2026-11-20T06:00:00Z', 100), s('v1', '2026-11-21T06:00:00Z', 110)];
    expect(buildGrowthSeries(samples, { measuredAt: '2026-12-02T00:10:00.000Z' }).measuredAt).toBe(
      '2026-12-02T00:10:00.000Z',
    );
    // Never earlier than the latest reading, and the reading when none is given.
    expect(buildGrowthSeries(samples, { measuredAt: '2026-11-01T00:00:00Z' }).measuredAt).toBe(
      '2026-11-21T06:00:00Z',
    );
    expect(buildGrowthSeries(samples).measuredAt).toBe('2026-11-21T06:00:00Z');
    expect(buildGrowthSeries([]).measuredAt).toBeNull();
  });
});

describe('buildGrowthSeries — only measured days (#412, #415)', () => {
  const START = '2026-09-01';

  it('leaves out a day a sweep stopped partway, so no unread video is carried as unchanged', () => {
    // Two videos gain 100 a day. On day 7 the sweep stopped partway: it read v1, not v2.
    const samples = [
      ...dailySamples('v1', START, 15, (d) => 1_000 + d * 100),
      ...dailySamples('v2', START, 15, (d) => 5_000 + d * 100).filter((_, d) => d !== 7),
    ];
    const sweepDays = daysFrom(START, 15).filter((_, d) => d !== 7);

    // Before #412 day 7 was a point: v1 as of day 7, v2 carried from day 6.
    const before = buildGrowthSeries(samples, { sweepDays });
    expect(before.points.find((p) => p.date === dayAfter(START, 7))?.views).toBe(1_700 + 5_600);

    const series = buildGrowthSeries(samples, { sweepDays, sweepDaysOnlyFrom: START });
    expect(series.points.map((p) => p.date)).toEqual(sweepDays);
    // Day 8 has both videos as of day 8; day 7's reading of v1 is counted there.
    expect(series.points.find((p) => p.date === dayAfter(START, 8))?.views).toBe(1_800 + 5_800);
    expect(series.viewsGained).toBe(2_800);
  });

  it("makes a week the sweep could not read a talent's only video 記録なし, not 0 (#415)", () => {
    // The talent's only video was private on days 8–19: no rows, and the (complete) sweeps
    // of those days did not measure this talent. Other channels kept the days sweep days.
    const samples = [
      ...dailySamples('v1', START, 8, (d) => 1_000 + d * 10),
      ...dailySamples('v1', START, 29, (d) => 1_000 + d * 10, 20),
    ];
    const siteDays = daysFrom(START, 29);
    const ownDays = siteDays.filter((_, d) => d < 8 || d > 19);

    // With the site-wide days, a private week reads as a gain of 0, and the next one as a surge…
    const siteWide = buildGrowthSeries(samples, { sweepDays: siteDays });
    expect(buildViewGains(siteWide.points)?.weeks.map((w) => w.views)).toEqual([70, 0, 140, 70]);

    // …with the talent's own days, they have no record.
    const series = buildGrowthSeries(samples, {
      sweepDays: ownDays,
      sweepDaysOnlyFrom: START,
    });
    expect(series.points.map((p) => p.date)).toEqual(ownDays);
    expect(buildViewGains(series.points)?.weeks.map((w) => w.views)).toEqual([70, null, null, 70]);
  });

  it('keeps every day with readings before the log starts', () => {
    const samples = dailySamples('v1', START, 6, (d) => 100 + d);
    const series = buildGrowthSeries(samples, {
      sweepDays: [dayAfter(START, 4), dayAfter(START, 5)],
      sweepDaysOnlyFrom: dayAfter(START, 4),
    });
    expect(series.points).toHaveLength(6);
  });

  it('has nothing to draw when no reading is on a measured day, but keeps when it was measured', () => {
    const series = buildGrowthSeries(
      dailySamples('v1', START, 3, (d) => 100 + d),
      {
        sweepDays: [],
        sweepDaysOnlyFrom: START,
        measuredAt: `${dayAfter(START, 2)}T06:00:00Z`,
      },
    );
    expect(series.points).toEqual([]);
    expect(series.hasData).toBe(false);
    expect(series.videoCount).toBe(1);
    expect(series.measuredAt).toBe(`${dayAfter(START, 2)}T06:00:00Z`);
  });
});
