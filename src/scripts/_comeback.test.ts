import { describe, expect, it } from 'vitest';

import { buildComebacks, type ComebackVideo } from './_comeback';
import type { VelocitySample } from './_velocity';

/**
 * One history sample as a terse tuple: `[capturedAt, viewCount, commentCount?]`. Likes never
 * influence the comeback detector, so they default to `null` (hidden); comments default to `null`
 * too, so a fixture must *opt in* to a confirming comment signal — exactly the asymmetry the
 * detector enforces (a hidden comment count cannot confirm a comeback).
 */
type Sample = [capturedAt: string, viewCount: number | null, commentCount?: number | null];

function video(
  videoId: string,
  opts: {
    talentId?: string;
    publishedAt?: string;
    title?: string;
    samples: ReadonlyArray<Sample>;
  },
): ComebackVideo {
  const samples: VelocitySample[] = opts.samples.map(([capturedAt, viewCount, commentCount]) => ({
    capturedAt,
    viewCount,
    likeCount: null,
    commentCount: commentCount === undefined ? null : commentCount,
  }));
  return {
    videoId,
    talentId: opts.talentId ?? 'A',
    // Default publish date is years before the fixtures' sample dates, so age >> MIN_AGE_DAYS;
    // the young-video test overrides it.
    publishedAt: opts.publishedAt ?? '2024-01-01T00:00:00Z',
    title: opts.title ?? `title-${videoId}`,
    samples,
  };
}

/**
 * The canonical genuine comeback: an old upload, dormant at ~+10 views/day, that suddenly jumps to
 * +4,000 views/day while comments actively grow (+120/day). Clears every gate — the fixture every
 * false-positive case is a perturbation of.
 */
function genuineComeback(videoId: string, talentId = 'A'): ComebackVideo {
  return video(videoId, {
    talentId,
    samples: [
      ['2026-06-01T00:00:00Z', 1_000_000, 500],
      ['2026-06-02T00:00:00Z', 1_000_010, 505],
      ['2026-06-03T00:00:00Z', 1_000_020, 510],
      ['2026-06-04T00:00:00Z', 1_004_020, 630], // +4000 views/day, +120 comments/day
    ],
  });
}

describe('buildComebacks — metadata & empty board', () => {
  it('returns an empty board with restated thresholds for no videos', () => {
    const payload = buildComebacks([]);
    expect(payload.entries).toEqual([]);
    expect(payload).toMatchObject({
      metric: 'comebacks',
      basis: 'dormant_video_view_velocity_surge_with_comment_confirmation',
      minAgeDays: 30,
      relativeMultiplier: 3,
      minAbsoluteViewsPerDay: 1000,
      topN: 12,
    });
  });
});

describe('buildComebacks — genuine comebacks are caught', () => {
  it('flags an old dormant video that surges with confirming comment growth', () => {
    const payload = buildComebacks([genuineComeback('hit')]);
    expect(payload.entries).toHaveLength(1);
    expect(payload.entries[0]).toMatchObject({
      videoId: 'hit',
      talentId: 'A',
      viewsPerDay: 4000,
      baselineViewsPerDay: 10,
      commentsPerDay: 120,
      surgeRatio: 80, // 4000 / max(10, 50 floor) = 80
      latestCapturedAt: '2026-06-04T00:00:00Z',
    });
    expect(payload.entries[0].ageDays).toBe(885); // 2024-01-01 → 2026-06-04
  });

  it('uses the longest-gap (dormant) pair as the baseline, not a mean polluted by surge rows', () => {
    // The delta-on-change reality: one long quiet gap (5 months, ~99 views/day) followed by fresh
    // surge rows. A mean/median over the prior pairs would be dragged up to ~3000/day by the surge
    // pair and the comeback would be masked (6000 / 3000 = only 2×); the longest-gap baseline stays
    // pinned to the dormant ~99/day, so the surge reads as the ~60× resurgence it actually is.
    const payload = buildComebacks([
      video('resurfaced', {
        samples: [
          ['2026-01-01T00:00:00Z', 1_000_000, 100], // dormant anchor
          ['2026-06-01T00:00:00Z', 1_015_000, 110], // +~99/day over ~151 days (the quiet gap)
          ['2026-06-01T12:00:00Z', 1_018_000, 200], // surge begins: +6000/day over 12h
          ['2026-06-02T00:00:00Z', 1_021_000, 290], // current: +6000 views/day, +180 comments/day
        ],
      }),
    ]);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['resurfaced']);
    expect(payload.entries[0].viewsPerDay).toBe(6000);
    expect(payload.entries[0].baselineViewsPerDay).toBeCloseTo(99.34, 1); // the dormant gap, not ~3000
  });

  it('still flags a small-channel comeback once it clears the absolute floor', () => {
    // A modest video (dormant ~+5/day) that genuinely breaks out past the 1000/day floor with
    // comments — the floor is a noise gate, not an exclusion of smaller talents.
    const payload = buildComebacks([
      video('small-breakout', {
        samples: [
          ['2026-06-01T00:00:00Z', 40_000, 80],
          ['2026-06-02T00:00:00Z', 40_005, 82],
          ['2026-06-03T00:00:00Z', 40_010, 84],
          ['2026-06-04T00:00:00Z', 41_510, 140], // +1500 views/day, +56 comments/day
        ],
      }),
    ]);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['small-breakout']);
    expect(payload.entries[0].viewsPerDay).toBe(1500);
  });
});

describe('buildComebacks — false positives are rejected (the headline guarantee)', () => {
  it('ignores a tiny video flapping: a 6× relative spike that fails the absolute floor', () => {
    // The crown-jewel guard. Dormant at +5/day, "spikes" to +30/day — a 6× relative jump — but
    // +30 views/day is far below the 1000/day floor, so it is NOT a comeback. This is exactly the
    // 10-views-to-30-views micro-jump the absolute threshold exists to kill.
    const payload = buildComebacks([
      video('tiny-flap', {
        samples: [
          ['2026-06-01T00:00:00Z', 1_000, 4],
          ['2026-06-02T00:00:00Z', 1_005, 5],
          ['2026-06-03T00:00:00Z', 1_010, 6],
          ['2026-06-04T00:00:00Z', 1_040, 12], // +30 views/day (6× baseline) but ≪ 1000 floor
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('ignores a literal 10→30 views micro-jump on a tiny video', () => {
    const payload = buildComebacks([
      video('micro', {
        samples: [
          ['2026-06-01T00:00:00Z', 10, 1],
          ['2026-06-02T00:00:00Z', 15, 2],
          ['2026-06-03T00:00:00Z', 20, 3],
          ['2026-06-04T00:00:00Z', 50, 9], // +30 views/day — noise, not a comeback
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('ignores a young video that is rising fast (that is Now Rising, not a comeback)', () => {
    // Same dual-threshold view spike + comment growth as a real comeback, but published 4 days
    // before the latest reading — far younger than MIN_AGE_DAYS, so it is not "resurfacing".
    const payload = buildComebacks([
      video('fresh', {
        publishedAt: '2026-06-01T00:00:00Z',
        samples: [
          ['2026-06-02T00:00:00Z', 1_000_000, 500],
          ['2026-06-03T00:00:00Z', 1_000_010, 505],
          ['2026-06-04T00:00:00Z', 1_000_020, 510],
          ['2026-06-05T00:00:00Z', 1_004_020, 630],
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('ignores a steadily-popular video with no relative spike (big absolute, only 1.2×)', () => {
    // Cruising at +5000/day and bumping to +6000/day clears the absolute floor easily, but +6000
    // is only 1.2× its own baseline — far short of 3× — so it never "came back" from anything.
    const payload = buildComebacks([
      video('steady', {
        samples: [
          ['2026-06-01T00:00:00Z', 1_000_000, 500],
          ['2026-06-02T00:00:00Z', 1_005_000, 700],
          ['2026-06-03T00:00:00Z', 1_010_000, 900],
          ['2026-06-04T00:00:00Z', 1_016_000, 1_150], // +6000 views/day = 1.2× baseline
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('ignores a view spike with flat comments (an algorithmic bump, not a fandom event)', () => {
    // Passes both view thresholds but comments are unchanged across the surge (0 comments/day),
    // so the confirming signal fails — likely an embed/recommendation blip, not real conversation.
    const payload = buildComebacks([
      video('silent-spike', {
        samples: [
          ['2026-06-01T00:00:00Z', 1_000_000, 500],
          ['2026-06-02T00:00:00Z', 1_000_010, 500],
          ['2026-06-03T00:00:00Z', 1_000_020, 500],
          ['2026-06-04T00:00:00Z', 1_004_020, 500], // +4000 views/day, +0 comments/day
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('ignores a view spike when comments are hidden (unconfirmable → dropped, NULL-safe)', () => {
    // Identical view surge to a real comeback, but the uploader hid comments (null on every
    // sample). The confirming signal is unavailable, so the candidate is dropped rather than
    // flagged on an unverifiable bump — a deliberate precision-over-recall choice.
    const payload = buildComebacks([
      video('comments-hidden', {
        samples: [
          ['2026-06-01T00:00:00Z', 1_000_000], // commentCount omitted → null
          ['2026-06-02T00:00:00Z', 1_000_010],
          ['2026-06-03T00:00:00Z', 1_000_020],
          ['2026-06-04T00:00:00Z', 1_004_020],
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });
});

describe('buildComebacks — indeterminate data is skipped, never fabricated', () => {
  it('drops a video whose newest pair is a counter reset (view decrease → null velocity)', () => {
    const payload = buildComebacks([
      video('reset', {
        samples: [
          ['2026-06-01T00:00:00Z', 1_000_000, 500],
          ['2026-06-02T00:00:00Z', 1_000_010, 505],
          ['2026-06-03T00:00:00Z', 1_004_000, 600],
          ['2026-06-04T00:00:00Z', 900_000, 610], // view count dropped → clamped to null
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('drops a video with fewer than three samples (no prior pair to form a baseline)', () => {
    const payload = buildComebacks([
      video('thin', {
        samples: [
          ['2026-06-03T00:00:00Z', 1_000_020, 510],
          ['2026-06-04T00:00:00Z', 1_004_020, 630],
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('drops a video whose newest two samples share a timestamp (zero gap → null velocity)', () => {
    const payload = buildComebacks([
      video('dup', {
        samples: [
          ['2026-06-01T00:00:00Z', 1_000_000, 500],
          ['2026-06-02T00:00:00Z', 1_000_010, 505],
          ['2026-06-04T00:00:00Z', 1_000_020, 510],
          ['2026-06-04T00:00:00Z', 1_004_020, 630], // duplicate sweep time
        ],
      }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  // The genuine-comeback sample series, reused by the publish-time edge cases below.
  const surgeSamples: ReadonlyArray<Sample> = [
    ['2026-06-01T00:00:00Z', 1_000_000, 500],
    ['2026-06-02T00:00:00Z', 1_000_010, 505],
    ['2026-06-03T00:00:00Z', 1_000_020, 510],
    ['2026-06-04T00:00:00Z', 1_004_020, 630],
  ];

  it('drops a video with an unparseable publish time (age cannot be established)', () => {
    const payload = buildComebacks([
      video('bad-date', { publishedAt: 'not-a-date', samples: surgeSamples }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('drops a video whose publish time is after the latest reading (negative age)', () => {
    const payload = buildComebacks([
      video('future', { publishedAt: '2030-01-01T00:00:00Z', samples: surgeSamples }),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('still computes a baseline when a prior pair has a counter reset (excludes the reset pair)', () => {
    // The middle prior pair decreases (null) and is excluded from the median; the remaining prior
    // pair (+10/day) forms the baseline, and the genuine current surge is still flagged.
    const payload = buildComebacks([
      video('prior-reset', {
        samples: [
          ['2026-06-01T00:00:00Z', 1_000_000, 500],
          ['2026-06-02T00:00:00Z', 1_000_010, 505], // +10/day (the surviving baseline pair)
          ['2026-06-03T00:00:00Z', 900_000, 506], // reset → excluded from baseline
          ['2026-06-04T00:00:00Z', 904_000, 626], // +4000/day current surge, +120 comments/day
        ],
      }),
    ]);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['prior-reset']);
    expect(payload.entries[0].baselineViewsPerDay).toBe(10);
  });
});

describe('buildComebacks — ranking & curation', () => {
  it('ranks the most dramatic resurrection first (a dead video outranks a modest one)', () => {
    // "dead": perfectly dormant (baseline 0), surges to +3000/day → surge = 3000 / 50 floor = 60.
    // "modest": baseline +800/day, surges to +2700/day → surge = 2700 / 800 = 3.375.
    const dead = video('dead', {
      samples: [
        ['2026-06-01T00:00:00Z', 500_000, 100],
        ['2026-06-02T00:00:00Z', 500_000, 100],
        ['2026-06-03T00:00:00Z', 500_000, 100],
        ['2026-06-04T00:00:00Z', 503_000, 250], // +3000 views/day, +150 comments/day
      ],
    });
    const modest = video('modest', {
      samples: [
        ['2026-06-01T00:00:00Z', 1_000_000, 500],
        ['2026-06-02T00:00:00Z', 1_000_800, 520],
        ['2026-06-03T00:00:00Z', 1_001_600, 540],
        ['2026-06-04T00:00:00Z', 1_004_300, 700], // +2700 views/day, +160 comments/day
      ],
    });
    const payload = buildComebacks([modest, dead]); // input order shouldn't matter
    expect(payload.entries.map((e) => e.videoId)).toEqual(['dead', 'modest']);
    expect(payload.entries[0].surgeRatio).toBe(60);
    expect(payload.entries[1].surgeRatio).toBe(3.375);
  });

  it('caps the board at top-N, keeping the highest surge ratios', () => {
    const make = (id: string, spikeTo: number) =>
      video(id, {
        samples: [
          ['2026-06-01T00:00:00Z', 1_000_000, 100],
          ['2026-06-02T00:00:00Z', 1_000_000, 100],
          ['2026-06-03T00:00:00Z', 1_000_000, 100],
          ['2026-06-04T00:00:00Z', spikeTo, 300],
        ],
      });
    // Baselines all 0, so surge ∝ current rate: c > b > a.
    const payload = buildComebacks(
      [make('a', 1_002_000), make('b', 1_005_000), make('c', 1_009_000)],
      { topN: 2 },
    );
    expect(payload.entries.map((e) => e.videoId)).toEqual(['c', 'b']);
    expect(payload.entries).toHaveLength(2);
  });

  it('breaks ties deterministically by current rate then videoId', () => {
    // Identical dormant baselines (0) and identical current surge (+3000/day) → equal surge ratio
    // and equal rate, so order falls back to videoId ascending.
    const twin = (id: string): ComebackVideo =>
      video(id, {
        samples: [
          ['2026-06-01T00:00:00Z', 500_000, 100],
          ['2026-06-02T00:00:00Z', 500_000, 100],
          ['2026-06-03T00:00:00Z', 500_000, 100],
          ['2026-06-04T00:00:00Z', 503_000, 250],
        ],
      });
    const payload = buildComebacks([twin('zeta'), twin('alpha')]);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['alpha', 'zeta']);
  });
});

describe('buildComebacks — sparkline & honest gaps', () => {
  it('attaches a bounded, ascending view-count series showing the flat-then-spike shape', () => {
    const payload = buildComebacks([genuineComeback('hit')], { maxSparkPoints: 3 });
    // Last 3 view counts, ascending by time — flat (…020) then the spike (…4020).
    expect(payload.entries[0].spark).toEqual([1_000_010, 1_000_020, 1_004_020]);
  });

  it('preserves a null view reading in the sparkline as a gap (never coerced to 0)', () => {
    const payload = buildComebacks(
      [
        video('gappy', {
          samples: [
            ['2026-05-30T00:00:00Z', null, 480], // not yet swept
            ['2026-06-01T00:00:00Z', 1_000_000, 500],
            ['2026-06-02T00:00:00Z', 1_000_010, 505],
            ['2026-06-03T00:00:00Z', 1_000_020, 510],
            ['2026-06-04T00:00:00Z', 1_004_020, 630],
          ],
        }),
      ],
      { maxSparkPoints: 8 },
    );
    expect(payload.entries[0].spark).toEqual([null, 1_000_000, 1_000_010, 1_000_020, 1_004_020]);
  });
});

describe('buildComebacks — thresholds are configurable for tuning', () => {
  it('respects a custom minAgeDays (a video too young by default qualifies when lowered)', () => {
    const young = video('young', {
      publishedAt: '2026-06-01T00:00:00Z', // 3 days before the latest reading
      samples: [
        ['2026-06-02T00:00:00Z', 1_000_000, 500],
        ['2026-06-03T00:00:00Z', 1_000_010, 505],
        ['2026-06-04T00:00:00Z', 1_004_010, 625],
      ],
    });
    expect(buildComebacks([young]).entries).toEqual([]); // default 30d → rejected
    expect(buildComebacks([young], { minAgeDays: 2 }).entries.map((e) => e.videoId)).toEqual([
      'young',
    ]);
  });

  it('respects a custom minAbsoluteViewsPerDay (lowering the floor admits a small surge)', () => {
    const small = video('small', {
      samples: [
        ['2026-06-01T00:00:00Z', 1_000, 4],
        ['2026-06-02T00:00:00Z', 1_005, 5],
        ['2026-06-03T00:00:00Z', 1_010, 6],
        ['2026-06-04T00:00:00Z', 1_040, 12], // +30 views/day, +6 comments/day
      ],
    });
    expect(buildComebacks([small]).entries).toEqual([]); // 1000 floor → rejected
    expect(
      buildComebacks([small], { minAbsoluteViewsPerDay: 25 }).entries.map((e) => e.videoId),
    ).toEqual(['small']);
  });

  it('respects a custom relativeMultiplier (raising it rejects a once-qualifying surge)', () => {
    // genuineComeback is a 400× surge over baseline, so a multiplier of 1000 rejects it.
    expect(buildComebacks([genuineComeback('hit')], { relativeMultiplier: 1000 }).entries).toEqual(
      [],
    );
  });
});
