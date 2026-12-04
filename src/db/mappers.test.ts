import { describe, expect, it } from 'vitest';
import { emptyBranchMatrixByYear } from '@/domain/branch/branch-matrix';

import {
  type AnalyticsSnapshotRow,
  type MilestoneRow,
  type MusicSongRow,
  type MusicVideoRow,
  type StreamRow,
  type TalentReplayRow,
  type TalentRow,
  toBranchMatrix,
  toComebacks,
  toFandomPulse,
  toMusicRankings,
  toMusicSong,
  toMusicVideo,
  toNowRising,
  toPredictions,
  toStream,
  toTalent,
  toTalentMilestone,
  toTalentReplay,
} from './mappers';

const talentRow: TalentRow = {
  id: 'pekora',
  name: 'Usada Pekora',
  nameJp: '兎田ぺこら',
  generation: 'gen3',
  debutDate: '2019-07-17',
  birthday: '01-12',
  color: '#42A5F5',
  youtubeChannelId: 'UC1DCedRgGHBdm81E1llLhOQ',
};

const streamRow: StreamRow = {
  id: 's-001',
  title: 'Minecraft 大型建築',
  hostId: 'pekora',
  startedAt: new Date('2024-03-04T11:00:00Z'),
  durationMin: 180,
  kind: 'collab',
  tags: ['minecraft', 'collab'],
};

describe('toTalent', () => {
  it('maps a row into the exact domain Talent shape', () => {
    expect(toTalent(talentRow)).toEqual({
      id: 'pekora',
      name: 'Usada Pekora',
      nameJp: '兎田ぺこら',
      generation: 'gen3',
      debutDate: '2019-07-17',
      birthday: '01-12',
      color: '#42A5F5',
      youtubeChannelId: 'UC1DCedRgGHBdm81E1llLhOQ',
    });
  });

  it('throws on an unknown generation (data-integrity boundary)', () => {
    expect(() => toTalent({ ...talentRow, generation: 'gen99' })).toThrow(/Invalid generation/);
  });
});

describe('toStream', () => {
  it('normalizes startedAt to an ISO string and keeps the domain shape', () => {
    const result = toStream(streamRow, ['pekora', 'marine']);
    expect(result.title).toBe('Minecraft 大型建築');
    expect(result.startedAt).toBe('2024-03-04T11:00:00.000Z');
    expect(result.kind).toBe('collab');
    expect(result.tags).toEqual(['minecraft', 'collab']);
    expect(result.hostId).toBe('pekora');
  });

  it('de-duplicates and sorts participant ids for deterministic output', () => {
    const result = toStream(streamRow, ['pekora', 'marine', 'pekora', 'flare']);
    expect(result.participantIds).toEqual(['flare', 'marine', 'pekora']);
  });

  it('handles a solo stream with a single participant', () => {
    const result = toStream({ ...streamRow, kind: 'solo' }, ['pekora']);
    expect(result.kind).toBe('solo');
    expect(result.participantIds).toEqual(['pekora']);
  });

  it('throws on an unknown stream kind', () => {
    expect(() => toStream({ ...streamRow, kind: 'duet' }, ['pekora'])).toThrow(
      /Invalid stream kind/,
    );
  });
});

describe('toTalentMilestone', () => {
  const row: MilestoneRow = {
    kind: 'most_viewed_stream',
    label: 'Most-viewed stream',
    streamId: 's-001',
    value: 1_200_000,
    achievedAt: new Date('2024-03-04T11:00:00Z'),
    computedAt: new Date('2026-06-13T18:00:00Z'),
  };

  it('serializes dates to ISO strings and preserves the rest', () => {
    expect(toTalentMilestone(row)).toEqual({
      kind: 'most_viewed_stream',
      label: 'Most-viewed stream',
      streamId: 's-001',
      value: 1_200_000,
      achievedAt: '2024-03-04T11:00:00.000Z',
      computedAt: '2026-06-13T18:00:00.000Z',
    });
  });

  it('keeps a hidden value and missing achievedAt as null (never coerced to 0)', () => {
    const result = toTalentMilestone({ ...row, value: null, achievedAt: null, streamId: null });
    expect(result.value).toBeNull();
    expect(result.achievedAt).toBeNull();
    expect(result.streamId).toBeNull();
  });
});

describe('toNowRising', () => {
  const entry = {
    videoId: 'v1',
    talentId: 'pekora',
    title: 'breakout stream',
    viewsPerDay: 1234.5,
    zScore: 2.1,
    latestCapturedAt: '2026-06-16T18:00:00Z',
    spark: [100, null, 400],
    baselineSize: 5,
  };
  const nowRisingRow: AnalyticsSnapshotRow = {
    key: 'now_rising',
    payload: {
      metric: 'now_rising',
      basis: 'views_per_day_zscore_vs_talent_baseline',
      minBaselineVideos: 3,
      topN: 20,
      entries: [entry],
    },
    computedAt: new Date('2026-06-17T05:30:00Z'),
  };

  it('maps a valid now_rising row to entries + ISO computedAt', () => {
    const view = toNowRising(nowRisingRow);
    expect(view.entries).toEqual([entry]);
    expect(view.computedAt).toBe('2026-06-17T05:30:00.000Z');
  });

  it('returns an empty board for an absent row', () => {
    expect(toNowRising(null)).toEqual({ entries: [], computedAt: null });
    expect(toNowRising(undefined)).toEqual({ entries: [], computedAt: null });
  });

  it('returns an empty board for a mismatched key, metric, or shape', () => {
    expect(toNowRising({ ...nowRisingRow, key: 'tag_engagement' }).entries).toEqual([]);
    expect(
      toNowRising({ ...nowRisingRow, payload: { metric: 'something_else', entries: [] } }).entries,
    ).toEqual([]);
    expect(toNowRising({ ...nowRisingRow, payload: { metric: 'now_rising' } }).entries).toEqual([]);
    expect(toNowRising({ ...nowRisingRow, payload: null }).entries).toEqual([]);
  });
});

describe('toFandomPulse', () => {
  const point = {
    capturedAt: '2026-06-16T17:21:27.330Z',
    viewsPerDay: 1130,
    likesPerDay: 31.17,
    commentsPerDay: 0.8,
    contributors: 49,
  };
  const fandomPulseRow: AnalyticsSnapshotRow = {
    key: 'fandom_pulse',
    payload: {
      metric: 'fandom_pulse',
      basis: 'sum_views_per_day_across_roster_by_sweep',
      sweepGapHours: 6,
      windowSize: 14,
      points: [point],
    },
    computedAt: new Date('2026-06-17T05:30:00Z'),
  };

  it('maps a valid fandom_pulse row to points + ISO computedAt', () => {
    const view = toFandomPulse(fandomPulseRow);
    expect(view.points).toEqual([point]);
    expect(view.computedAt).toBe('2026-06-17T05:30:00.000Z');
  });

  it('returns an empty heartbeat for an absent row', () => {
    expect(toFandomPulse(null)).toEqual({ points: [], computedAt: null });
    expect(toFandomPulse(undefined)).toEqual({ points: [], computedAt: null });
  });

  it('returns an empty heartbeat for a mismatched key, metric, or shape', () => {
    expect(toFandomPulse({ ...fandomPulseRow, key: 'now_rising' }).points).toEqual([]);
    expect(
      toFandomPulse({ ...fandomPulseRow, payload: { metric: 'something_else', points: [] } })
        .points,
    ).toEqual([]);
    expect(
      toFandomPulse({ ...fandomPulseRow, payload: { metric: 'fandom_pulse' } }).points,
    ).toEqual([]);
    expect(toFandomPulse({ ...fandomPulseRow, payload: null }).points).toEqual([]);
  });
});

describe('toBranchMatrix', () => {
  const matrixByYear = emptyBranchMatrixByYear();
  const computedAt = new Date('2026-12-04T05:30:00Z');

  it('reads a payload that counts sessions (#426)', () => {
    const row: AnalyticsSnapshotRow = {
      key: 'branch_matrix',
      payload: { metric: 'branch_matrix', countedBy: 'session', matrixByYear },
      computedAt,
    };
    expect(toBranchMatrix(row)).toEqual({
      matrixByYear,
      computedAt: '2026-12-04T05:30:00.000Z',
      waitingForRecount: false,
    });
  });

  it('shows none from a payload stored before, which counted videos, and says it waits', () => {
    const row: AnalyticsSnapshotRow = {
      key: 'branch_matrix',
      payload: { metric: 'branch_matrix', matrixByYear },
      computedAt,
    };
    expect(toBranchMatrix(row)).toEqual({
      matrixByYear: null,
      computedAt: null,
      waitingForRecount: true,
    });
  });

  it('waits for nothing when there is no snapshot at all', () => {
    const none = { matrixByYear: null, computedAt: null, waitingForRecount: false };
    expect(toBranchMatrix(null)).toEqual(none);
    expect(
      toBranchMatrix({ key: 'branch_matrix', payload: { metric: 'other' }, computedAt }),
    ).toEqual(none);
  });
});

describe('toComebacks', () => {
  const entry = {
    videoId: 'v1',
    talentId: 'pekora',
    title: '2021 karaoke, somehow trending again',
    viewsPerDay: 6000,
    baselineViewsPerDay: 99.34,
    surgeRatio: 60.4,
    commentsPerDay: 180,
    ageDays: 885,
    latestCapturedAt: '2026-06-16T18:00:00Z',
    spark: [1_000_000, null, 1_004_020],
  };
  const comebackRow: AnalyticsSnapshotRow = {
    key: 'comebacks',
    payload: {
      metric: 'comebacks',
      basis: 'dormant_video_view_velocity_surge_with_comment_confirmation',
      minAgeDays: 30,
      relativeMultiplier: 3,
      minAbsoluteViewsPerDay: 1000,
      topN: 12,
      entries: [entry],
    },
    computedAt: new Date('2026-06-17T05:30:00Z'),
  };

  it('maps a valid comebacks row to entries + ISO computedAt', () => {
    const view = toComebacks(comebackRow);
    expect(view.entries).toEqual([entry]);
    expect(view.computedAt).toBe('2026-06-17T05:30:00.000Z');
  });

  it('returns an empty board for an absent row', () => {
    expect(toComebacks(null)).toEqual({ entries: [], computedAt: null });
    expect(toComebacks(undefined)).toEqual({ entries: [], computedAt: null });
  });

  it('returns an empty board for a mismatched key, metric, or shape', () => {
    expect(toComebacks({ ...comebackRow, key: 'now_rising' }).entries).toEqual([]);
    expect(
      toComebacks({ ...comebackRow, payload: { metric: 'something_else', entries: [] } }).entries,
    ).toEqual([]);
    expect(toComebacks({ ...comebackRow, payload: { metric: 'comebacks' } }).entries).toEqual([]);
    expect(toComebacks({ ...comebackRow, payload: null }).entries).toEqual([]);
  });
});

describe('toPredictions', () => {
  const entry = {
    videoId: 'v1',
    talentId: 'pekora',
    title: 'almost a million',
    currentViews: 990_000,
    targetMilestone: 1_000_000,
    progress: 0.99,
    viewsPerDay: 5000,
    etaDaysSoonest: 1,
    etaDaysLatest: 3,
    latestCapturedAt: '2026-06-20T18:00:00Z',
  };
  const predictionsRow: AnalyticsSnapshotRow = {
    key: 'predictions',
    payload: {
      metric: 'predictions',
      basis: 'linear_trend_extrapolation_to_next_milestone_with_confidence_band',
      maxHorizonDays: 180,
      confidenceZ: 1.645,
      topN: 12,
      entries: [entry],
    },
    computedAt: new Date('2026-06-21T05:30:00Z'),
  };

  it('maps a valid predictions row to entries + ISO computedAt', () => {
    const view = toPredictions(predictionsRow);
    expect(view.entries).toEqual([entry]);
    expect(view.computedAt).toBe('2026-06-21T05:30:00.000Z');
  });

  it('returns an empty board for an absent row', () => {
    expect(toPredictions(null)).toEqual({ entries: [], computedAt: null });
    expect(toPredictions(undefined)).toEqual({ entries: [], computedAt: null });
  });

  it('returns an empty board for a mismatched key, metric, or shape', () => {
    expect(toPredictions({ ...predictionsRow, key: 'comebacks' }).entries).toEqual([]);
    expect(
      toPredictions({ ...predictionsRow, payload: { metric: 'something_else', entries: [] } })
        .entries,
    ).toEqual([]);
    expect(
      toPredictions({ ...predictionsRow, payload: { metric: 'predictions' } }).entries,
    ).toEqual([]);
    expect(toPredictions({ ...predictionsRow, payload: null }).entries).toEqual([]);
  });
});

describe('toTalentReplay', () => {
  const replayRow: TalentReplayRow = {
    payload: {
      metric: 'resonance_replay',
      basis: 'view_count_bar_race_with_comment_velocity_chapters',
      talentId: 'pekora',
      startedAt: '2026-01-01T00:00:00.000Z',
      endedAt: '2026-01-10T00:00:00.000Z',
      frameCount: 10,
      spikeMultiplier: 5,
      minCommentVelocity: 10,
      racers: [{ videoId: 'v1', title: 'Debut', values: [0, null, 900] }],
      chapters: [
        {
          startedAt: '2026-01-05T00:00:00.000Z',
          endedAt: '2026-01-10T00:00:00.000Z',
          videoId: 'v1',
          title: 'Debut',
          commentsPerDay: 200,
          baselineCommentsPerDay: 2,
          spikeRatio: 100,
        },
      ],
    },
    computedAt: new Date('2026-06-21T05:30:00Z'),
  };

  it('maps a valid replay row to the bounded view + ISO computedAt', () => {
    const view = toTalentReplay(replayRow);
    expect(view.startedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(view.endedAt).toBe('2026-01-10T00:00:00.000Z');
    expect(view.frameCount).toBe(10);
    expect(view.spikeMultiplier).toBe(5);
    expect(view.minCommentVelocity).toBe(10);
    expect(view.racers).toHaveLength(1);
    expect(view.racers[0].values).toEqual([0, null, 900]);
    expect(view.chapters[0].spikeRatio).toBe(100);
    expect(view.computedAt).toBe('2026-06-21T05:30:00.000Z');
  });

  it('returns the empty view for an absent row', () => {
    expect(toTalentReplay(null)).toEqual({
      startedAt: null,
      endedAt: null,
      frameCount: 0,
      spikeMultiplier: null,
      minCommentVelocity: null,
      racers: [],
      chapters: [],
      computedAt: null,
    });
    expect(toTalentReplay(undefined).racers).toEqual([]);
  });

  it('returns the empty view for a mismatched metric, missing arrays, or non-object payload', () => {
    expect(toTalentReplay({ ...replayRow, payload: { metric: 'something_else' } }).racers).toEqual(
      [],
    );
    // metric ok but racers/chapters not arrays → empty (never trust a half-written payload).
    expect(
      toTalentReplay({
        ...replayRow,
        payload: { metric: 'resonance_replay', racers: 'nope', chapters: [] },
      }).frameCount,
    ).toBe(0);
    expect(toTalentReplay({ ...replayRow, payload: null }).chapters).toEqual([]);
  });
});

describe('toMusicVideo', () => {
  const musicRow: MusicVideoRow = {
    id: 'm-001',
    title: 'フォニイ / Cover',
    hostId: 'suisei',
    startedAt: new Date('2023-06-01T12:00:00Z'),
    durationMin: 4,
    kind: 'collab',
    tags: ['cover', 'フォニイ'],
    viewCount: 1234,
    likeCount: null,
    commentCount: 56,
  };

  it('maps a row into the exact MusicVideo shape, passing hidden counts through as null', () => {
    expect(toMusicVideo(musicRow, ['suisei', 'miko'])).toEqual({
      id: 'm-001',
      title: 'フォニイ / Cover',
      hostId: 'suisei',
      startedAt: '2023-06-01T12:00:00.000Z',
      durationMin: 4,
      kind: 'collab',
      participantIds: ['miko', 'suisei'],
      tags: ['cover', 'フォニイ'],
      viewCount: 1234,
      likeCount: null,
      commentCount: 56,
    });
  });

  it('unions the host into participants when the edge row is missing', () => {
    expect(toMusicVideo(musicRow, ['miko']).participantIds).toEqual(['miko', 'suisei']);
  });

  it('rejects an invalid stream kind', () => {
    expect(() => toMusicVideo({ ...musicRow, kind: 'duet' }, [])).toThrow(/Invalid stream kind/);
  });
});

describe('toMusicSong', () => {
  const songVideos = [
    {
      videoId: 'v1',
      hostId: 'suisei',
      kind: 'cover',
      startedAt: '2023-01-01T00:00:00Z',
      viewCount: 3000,
    },
    {
      videoId: 'v2',
      hostId: 'miko',
      kind: 'cover',
      startedAt: '2023-02-01T00:00:00Z',
      viewCount: null,
    },
  ];
  const songRow: MusicSongRow = {
    songKey: 'フォニイ',
    displayName: 'フォニイ',
    videoCount: 2,
    talentCount: 3,
    totalViews: 5000,
    originalCount: 0,
    coverCount: 2,
    videos: songVideos,
    computedAt: new Date('2026-07-19T05:30:00Z'),
  };

  it('maps a row into the exact view, with ISO computedAt and nullable totalViews', () => {
    expect(toMusicSong(songRow)).toEqual({
      songKey: 'フォニイ',
      displayName: 'フォニイ',
      videoCount: 2,
      talentCount: 3,
      totalViews: 5000,
      originalCount: 0,
      coverCount: 2,
      videos: songVideos,
      computedAt: '2026-07-19T05:30:00.000Z',
    });
  });

  it('returns null for an absent song (the notFound signal)', () => {
    expect(toMusicSong(null)).toBeNull();
    expect(toMusicSong(undefined)).toBeNull();
  });

  it('drops malformed video refs rather than crashing, and tolerates a non-array', () => {
    const dirty = toMusicSong({
      ...songRow,
      videos: [songVideos[0], { videoId: 'bad' }, 'nope'],
    });
    expect(dirty?.videos).toEqual([songVideos[0]]);
    expect(toMusicSong({ ...songRow, videos: null })?.videos).toEqual([]);
  });
});

describe('toMusicRankings', () => {
  const rising = {
    songKey: 'idol',
    displayName: 'アイドル',
    viewsGained: 12345,
    latestViews: 999999,
    videoCount: 4,
    spanDays: 7,
  };
  const arrival = {
    songKey: 'newsong',
    displayName: 'New Song',
    startedAt: '2026-07-15T00:00:00Z',
    videoCount: 1,
    latestViews: 100,
  };
  const rankingsRow: AnalyticsSnapshotRow = {
    key: 'music_rankings',
    payload: {
      metric: 'music_rankings',
      observationStart: '2026-06-01T00:00:00Z',
      rising7d: [rising],
      rising30d: [rising],
      newArrivals: [arrival],
      topN: 20,
      newArrivalWindowDays: 30,
    },
    computedAt: new Date('2026-07-19T05:30:00Z'),
  };

  it('maps a valid row to the three boards + observationStart + ISO computedAt', () => {
    const view = toMusicRankings(rankingsRow);
    expect(view.rising7d).toEqual([rising]);
    expect(view.rising30d).toEqual([rising]);
    expect(view.newArrivals).toEqual([arrival]);
    expect(view.observationStart).toBe('2026-06-01T00:00:00Z');
    expect(view.computedAt).toBe('2026-07-19T05:30:00.000Z');
  });

  it('returns empty boards for an absent row', () => {
    expect(toMusicRankings(null)).toEqual({
      observationStart: null,
      rising7d: [],
      rising30d: [],
      newArrivals: [],
      computedAt: null,
    });
  });

  it('returns empty boards for a mismatched key, metric, or shape', () => {
    expect(toMusicRankings({ ...rankingsRow, key: 'now_rising' }).rising7d).toEqual([]);
    expect(
      toMusicRankings({ ...rankingsRow, payload: { metric: 'other', rising7d: [] } }).rising7d,
    ).toEqual([]);
    expect(
      toMusicRankings({ ...rankingsRow, payload: { metric: 'music_rankings' } }).newArrivals,
    ).toEqual([]);
    expect(toMusicRankings({ ...rankingsRow, payload: null }).rising7d).toEqual([]);
  });
});
