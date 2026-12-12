import { describe, expect, it } from 'vitest';

import {
  buildReplay,
  CHAPTER_BASELINE_FLOOR,
  CHAPTER_MAX_SPIKE_RATIO,
  CHAPTER_MIN_COMMENT_VELOCITY,
  CHAPTER_SPIKE_MULTIPLIER,
  MAX_FRAMES,
  type ReplayVideo,
} from './_replay';
import type { VelocitySample } from './_velocity';

const DAY_MS = 86_400_000;
/** Fixed epoch so every fixture timestamp is deterministic (no wall-clock). */
const BASE_MS = Date.parse('2026-01-01T00:00:00.000Z');

/** ISO timestamp `dayOffset` days after the fixed epoch. */
function iso(dayOffset: number): string {
  return new Date(BASE_MS + dayOffset * DAY_MS).toISOString();
}

/** One history reading at `dayOffset` days; like is irrelevant here so it stays hidden (null). */
function s(
  dayOffset: number,
  viewCount: number | null,
  commentCount: number | null = null,
): VelocitySample {
  return { capturedAt: iso(dayOffset), viewCount, likeCount: null, commentCount };
}

/** A `ReplayVideo` from a list of samples. */
function video(
  videoId: string,
  samples: VelocitySample[],
  title = `title-${videoId}`,
): ReplayVideo {
  return { videoId, title, samples };
}

// ---------------------------------------------------------------------------
// Empty / degenerate inputs → null (encouraging empty state, no row written)
// ---------------------------------------------------------------------------

describe('buildReplay — empty / degenerate inputs', () => {
  it('returns null for no videos', () => {
    expect(buildReplay('pekora', [])).toBeNull();
  });

  it('returns null when there is no real time span (a single distinct sweep time)', () => {
    // One video, one sample → only one distinct timestamp → nothing to animate.
    expect(buildReplay('pekora', [video('v1', [s(0, 100)])])).toBeNull();
    // Two samples sharing a timestamp also collapse to one distinct time.
    expect(buildReplay('pekora', [video('v1', [s(0, 100), s(0, 150)])])).toBeNull();
  });

  it('returns null when every view count is hidden/absent (no race possible)', () => {
    expect(
      buildReplay('pekora', [video('v1', [s(0, null, 5), s(1, null, 9), s(2, null, 30)])]),
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Frame downsampling — bounded count, even spacing, no data loss
// ---------------------------------------------------------------------------

describe('buildReplay — frame downsampling', () => {
  /** Ten daily readings, views = day × 100 (0, 100, …, 900). */
  const tenDaily = video(
    'v1',
    Array.from({ length: 10 }, (_, day) => s(day, day * 100)),
  );

  it('uses one frame per distinct sweep when below the cap; preserves first and last exactly', () => {
    const replay = buildReplay('pekora', [tenDaily]);
    if (!replay) throw new Error('expected a replay');

    // 10 distinct times < MAX_FRAMES → one frame each, evenly spaced on the integer days.
    expect(replay.frameCount).toBe(10);
    expect(replay.startedAt).toBe(iso(0));
    expect(replay.endedAt).toBe(iso(9));

    const values = replay.racers[0].values;
    expect(values).toHaveLength(10);
    // No data loss: the grid lands on each day, so every reading is preserved.
    expect(values).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900]);
    // The peak/latest is never dropped by the downsample.
    expect(values[values.length - 1]).toBe(900);
  });

  it('downsamples to a bounded, evenly-spaced grid that still keeps the latest value', () => {
    const replay = buildReplay('pekora', [tenDaily], { maxFrames: 5 });
    if (!replay) throw new Error('expected a replay');

    expect(replay.frameCount).toBe(5);
    // Grid over [day0, day9] at f/4 → days 0, 2.25, 4.5, 6.75, 9; carry-forward "as-of".
    expect(replay.racers[0].values).toEqual([0, 200, 400, 600, 900]);
    expect(replay.startedAt).toBe(iso(0));
    expect(replay.endedAt).toBe(iso(9));
  });

  it('never exceeds MAX_FRAMES no matter how dense the history is', () => {
    const dense = video(
      'v1',
      Array.from({ length: 200 }, (_, i) => s(i, i * 10)),
    );
    const replay = buildReplay('pekora', [dense]);
    if (!replay) throw new Error('expected a replay');

    expect(replay.frameCount).toBe(MAX_FRAMES);
    expect(replay.racers[0].values).toHaveLength(MAX_FRAMES);
    // Latest reading is still the final frame (199 × 10 = 1990).
    expect(replay.racers[0].values[MAX_FRAMES - 1]).toBe(1990);
  });

  it('resolves equal-timestamp duplicate sweeps to the highest (latest-corrected) count', () => {
    // Two readings share day 0 (100 then a correction up to 150); day 1 = 200.
    const replay = buildReplay('pekora', [video('v1', [s(0, 100), s(0, 150), s(1, 200)])]);
    if (!replay) throw new Error('expected a replay');

    expect(replay.frameCount).toBe(2); // distinct times = {day0, day1}
    expect(replay.racers[0].values).toEqual([150, 200]);
  });

  it('marks frames before a video first appears as null gaps, never a fabricated 0', () => {
    const early = video('early', [s(0, 10), s(3, 40)]); // tracked from day 0
    const late = video('late', [s(2, 5), s(3, 9)]); // first appears on day 2
    const replay = buildReplay('pekora', [early, late]);
    if (!replay) throw new Error('expected a replay');

    // distinct times = {0, 2, 3} → 3 frames at days 0, 1.5, 3.
    expect(replay.frameCount).toBe(3);
    const lateRacer = replay.racers.find((r) => r.videoId === 'late');
    if (!lateRacer) throw new Error('expected late racer');
    // Before day 2 → null gap; day 3 → its latest count.
    expect(lateRacer.values).toEqual([null, null, 9]);
  });
});

// ---------------------------------------------------------------------------
// Racer selection — top-N by final views, ordered, bounded
// ---------------------------------------------------------------------------

describe('buildReplay — racer selection', () => {
  it('keeps only the top-N videos by final view count, ordered descending', () => {
    const a = video('a', [s(0, 10), s(1, 100)]); // final 100
    const b = video('b', [s(0, 10), s(1, 300)]); // final 300
    const c = video('c', [s(0, 10), s(1, 200)]); // final 200
    const replay = buildReplay('pekora', [a, b, c], { maxRaceVideos: 2 });
    if (!replay) throw new Error('expected a replay');

    expect(replay.racers.map((r) => r.videoId)).toEqual(['b', 'c']); // 300, 200; 100 dropped
    expect(replay.racers).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Chapter detection — comment-velocity spikes as unsupervised event detectors
// ---------------------------------------------------------------------------

describe('buildReplay — chapter detection', () => {
  /**
   * A video whose comments tick along at ~`base`/day, then jump by `spikeDelta` on `spikeDay`.
   * Views climb steadily so the payload always has a race; comments carry the event signal.
   */
  function spiky(
    videoId: string,
    days: number,
    base: number,
    spikeDay: number,
    spikeDelta: number,
  ): ReplayVideo {
    const samples: VelocitySample[] = [];
    let comments = 0;
    for (let day = 0; day <= days; day += 1) {
      if (day > 0) comments += day === spikeDay ? spikeDelta : base;
      samples.push(s(day, 1000 + day * 100, comments));
    }
    return video(videoId, samples);
  }

  it('flags a comment-velocity spike far above the baseline as a chapter', () => {
    // base 2/day, one +200 jump landing on day 4 → 200/day vs a median pace of 2/day.
    const replay = buildReplay('pekora', [spiky('v1', 5, 2, 4, 200)]);
    if (!replay) throw new Error('expected a replay');

    expect(replay.chapters).toHaveLength(1);
    const chapter = replay.chapters[0];
    expect(chapter.videoId).toBe('v1');
    expect(chapter.startedAt).toBe(iso(4)); // end of the day3→day4 surge pair
    expect(chapter.endedAt).toBe(iso(5)); // last chapter → series end
    expect(chapter.commentsPerDay).toBe(200);
    expect(chapter.baselineCommentsPerDay).toBe(2);
    expect(chapter.spikeRatio).toBe(40); // 200 / max(2, floor 5)
  });

  it('detects nothing on a plateau (steady small growth, no surge)', () => {
    // Steady 2 comments/day throughout → median 2, nothing clears 5× / the absolute floor.
    const steady = video(
      'v1',
      Array.from({ length: 8 }, (_, day) => s(day, 1000 + day * 100, day * 2)),
    );
    const replay = buildReplay('pekora', [steady]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters).toEqual([]);
  });

  it('never invents a chapter from hidden comment counts (null, never coerced to 0)', () => {
    // Views present (so a race exists) but comments hidden everywhere.
    const hidden = video(
      'v1',
      Array.from({ length: 6 }, (_, day) => s(day, 1000 + day * 500, null)),
    );
    const replay = buildReplay('pekora', [hidden]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters).toEqual([]);
  });

  it('never flags a counter reset / mass deletion (a negative comment rate) as a spike', () => {
    // Comments flat at 100 then collapse to 0 (a deletion, −100/day) — a drop is never an event.
    const reset = video('v1', [
      s(0, 1000, 100),
      s(1, 1100, 100),
      s(2, 1200, 100),
      s(3, 1300, 100),
      s(4, 1400, 0),
    ]);
    const replay = buildReplay('pekora', [reset]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters).toEqual([]);
  });

  it('rejects a big *relative* jump that is tiny in absolute terms (the false-positive guard)', () => {
    // 0,0,0,3 comments → the day3 pair is "infinitely" above a ~0 baseline but only +3/day,
    // far below the absolute floor → not an event.
    const tiny = video('v1', [s(0, 1000, 0), s(1, 1100, 0), s(2, 1200, 0), s(3, 1300, 3)]);
    const replay = buildReplay('pekora', [tiny]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters).toEqual([]);
  });

  it('detects an event on a non-racing video (chapters scan the whole catalogue)', () => {
    const giant = video(
      'giant',
      Array.from({ length: 6 }, (_, day) => s(day, 1_000_000 + day * 100_000, day)),
    ); // huge views, calm comments
    const sleeper = spiky('sleeper', 5, 2, 3, 300); // small views, real comment surge
    const replay = buildReplay('pekora', [giant, sleeper], { maxRaceVideos: 1 });
    if (!replay) throw new Error('expected a replay');

    // Only the giant races…
    expect(replay.racers.map((r) => r.videoId)).toEqual(['giant']);
    // …but the chapter comes from the (non-racing) sleeper.
    expect(replay.chapters).toHaveLength(1);
    expect(replay.chapters[0].videoId).toBe('sleeper');
  });
});

// ---------------------------------------------------------------------------
// Chapter merging / capping / ranges
// ---------------------------------------------------------------------------

describe('buildReplay — chapter merge, cap, and ranges', () => {
  /** A video with two spikes (day 4 = +`d1`, day 6 = +`d2`) over a 2/day baseline. */
  const twoSpikes = video('v1', [
    s(0, 1000, 0),
    s(1, 1100, 2),
    s(2, 1200, 4),
    s(3, 1300, 6),
    s(4, 1400, 206), // +200/day
    s(5, 1500, 208),
    s(6, 1600, 508), // +300/day
    s(7, 1700, 510),
    s(8, 1800, 512),
  ]);

  it('merges spikes within the cooldown window into one chapter (keeps the strongest)', () => {
    // Default 14-day cooldown: the day-4 (200/day) and day-6 (300/day) spikes are 2 days apart →
    // one chapter, the stronger (day 6, 300/day).
    const replay = buildReplay('pekora', [twoSpikes]);
    if (!replay) throw new Error('expected a replay');

    expect(replay.chapters).toHaveLength(1);
    expect(replay.chapters[0].startedAt).toBe(iso(6));
    expect(replay.chapters[0].commentsPerDay).toBe(300);
  });

  it('keeps both spikes when the cooldown is short, ascending by time with chained ranges', () => {
    const replay = buildReplay('pekora', [twoSpikes], { cooldownDays: 1 });
    if (!replay) throw new Error('expected a replay');

    expect(replay.chapters.map((c) => c.startedAt)).toEqual([iso(4), iso(6)]);
    // Range of chapter 0 ends where chapter 1 begins; the last ends at the series end (day 8).
    expect(replay.chapters[0].endedAt).toBe(iso(6));
    expect(replay.chapters[1].endedAt).toBe(iso(8));
    expect(replay.endedAt).toBe(iso(8));
  });

  it('caps the chapter list at maxChapters, keeping the strongest, returned time-ascending', () => {
    // Three well-separated spikes of increasing strength; keep the top 2 by ratio, time-ordered.
    const triple = video('v1', [
      s(0, 1000, 0),
      s(1, 1100, 2),
      s(2, 1200, 102), // +100/day  (day 2)
      s(3, 1300, 104),
      s(4, 1400, 304), // +200/day  (day 4)
      s(5, 1500, 306),
      s(6, 1600, 606), // +300/day  (day 6)
      s(7, 1700, 608),
    ]);
    const replay = buildReplay('pekora', [triple], { cooldownDays: 1, maxChapters: 2 });
    if (!replay) throw new Error('expected a replay');

    // Strongest two are day 6 (300×) and day 4 (200×); returned ascending by time.
    expect(replay.chapters.map((c) => c.startedAt)).toEqual([iso(4), iso(6)]);
    expect(replay.chapters.map((c) => c.commentsPerDay)).toEqual([200, 300]);
  });
});

// ---------------------------------------------------------------------------
// Payload shape + determinism
// ---------------------------------------------------------------------------

describe('buildReplay — payload metadata and determinism', () => {
  const sample = [
    video('v1', [s(0, 1000, 0), s(1, 1100, 2), s(2, 1200, 4), s(3, 1300, 204), s(4, 1400, 206)]),
    video('v2', [s(0, 500, 0), s(1, 700, 1), s(2, 900, 2)]),
  ];

  it('echoes the self-describing metric, basis, talent, and thresholds', () => {
    const replay = buildReplay('pekora', sample);
    if (!replay) throw new Error('expected a replay');

    expect(replay.metric).toBe('resonance_replay');
    expect(replay.basis).toBe('view_count_bar_race_with_comment_velocity_chapters');
    expect(replay.talentId).toBe('pekora');
    expect(replay.spikeMultiplier).toBe(CHAPTER_SPIKE_MULTIPLIER);
    expect(replay.minCommentVelocity).toBe(CHAPTER_MIN_COMMENT_VELOCITY);
  });

  it('is order-independent: shuffled sample/video order yields an identical payload', () => {
    const shuffled = [
      video('v2', [s(2, 900, 2), s(0, 500, 0), s(1, 700, 1)]),
      video('v1', [s(3, 1300, 204), s(0, 1000, 0), s(4, 1400, 206), s(2, 1200, 4), s(1, 1100, 2)]),
    ];
    expect(buildReplay('pekora', shuffled)).toEqual(buildReplay('pekora', sample));
  });
});

// ---------------------------------------------------------------------------
// #381 — the publish burst, the baseline floor, and the ratio cap on realistic shapes
// ---------------------------------------------------------------------------

describe('buildReplay — publish burst and sensible ratios (#381)', () => {
  /**
   * A video published on day 0, read once a day from day 0 to `lastDay`, gaining `perDay(day)`
   * comments between day − 1 and day. Views climb so a race always exists.
   */
  function shaped(videoId: string, perDay: (day: number) => number, lastDay = 60): ReplayVideo {
    const samples: VelocitySample[] = [];
    let comments = 0;
    for (let day = 0; day <= lastDay; day += 1) {
      if (day > 0) comments += perDay(day);
      samples.push(s(day, 10_000 + day * 1000, comments));
    }
    return { videoId, title: `title-${videoId}`, samples, publishedAt: iso(0) };
  }

  /** A typical MV: thousands of comments in the first days, then about one a day. */
  const mvBurst = (day: number): number =>
    day === 1 ? 4034 : day === 2 ? 900 : day === 3 ? 300 : day <= 6 ? 40 : 1;

  it('does not turn the publish-day burst into a chapter', () => {
    const replay = buildReplay('suisei', [shaped('mv', mvBurst)]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters).toEqual([]);
  });

  it('without a publish time the burst is judged, but the ratio is still capped', () => {
    const unknown = { ...shaped('mv', mvBurst), publishedAt: null };
    const replay = buildReplay('suisei', [unknown]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters.map((c) => c.commentsPerDay)).toEqual([4034]);
    expect(replay.chapters[0].spikeRatio).toBe(CHAPTER_MAX_SPIKE_RATIO); // not "2,017×"
  });

  it('ignores a video read only inside its publish week', () => {
    const replay = buildReplay('suisei', [shaped('new', mvBurst, 6)]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters).toEqual([]);
  });

  it('keeps a real later surge on the same MV, with a capped ratio and the true pace', () => {
    const replay = buildReplay('suisei', [shaped('mv', (d) => (d === 40 ? 600 : mvBurst(d)))]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters).toHaveLength(1);
    const chapter = replay.chapters[0];
    expect(chapter.startedAt).toBe(iso(40));
    expect(chapter.commentsPerDay).toBe(600);
    expect(chapter.baselineCommentsPerDay).toBe(1); // the real median after the publish week
    expect(chapter.spikeRatio).toBe(CHAPTER_MAX_SPIKE_RATIO); // 600 / 5 = 120 → capped
  });

  it('does not count a quiet stream reaching 13 comments a day as an event', () => {
    const replay = buildReplay('suisei', [shaped('stream', (d) => (d === 30 ? 13 : 1))]);
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters).toEqual([]);
    expect(CHAPTER_BASELINE_FLOOR * CHAPTER_SPIKE_MULTIPLIER).toBe(CHAPTER_MIN_COMMENT_VELOCITY);
  });

  it('judges a busy video against its own pace: 3× is normal noise, 8× is an event', () => {
    const busy3 = buildReplay('suisei', [shaped('busy', (d) => (d === 30 ? 600 : 200))]);
    expect(busy3?.chapters).toEqual([]);

    const busy8 = buildReplay('suisei', [shaped('busy', (d) => (d === 30 ? 1600 : 200))]);
    expect(busy8?.chapters.map((c) => [c.commentsPerDay, c.spikeRatio])).toEqual([[1600, 8]]);
  });

  it('ranks chapters that tie at the cap by their comments a day', () => {
    const smaller = shaped('a', (d) => (d === 30 ? 700 : 1));
    const bigger = shaped('b', (d) => (d === 31 ? 3000 : 1));
    const replay = buildReplay('suisei', [smaller, bigger], { maxChapters: 1 });
    if (!replay) throw new Error('expected a replay');
    expect(replay.chapters.map((c) => c.videoId)).toEqual(['b']);
  });
});
