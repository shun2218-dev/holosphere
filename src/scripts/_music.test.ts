import { describe, expect, it } from 'vitest';

import { heroArtOf, pickSongHero } from '@/domain/song/song-hero';
import { collectSongHub, hubVideos } from '@/domain/song/song-hub';
import type { GrowthSample } from '@/domain/talent/growth';
import { type MusicVideo, normalizeForSearch } from '@/domain/video/music';

import {
  buildMusicRankings,
  DEFAULT_NEW_ARRIVAL_DAYS,
  DEFAULT_TOP_N,
  groupMusicSongs,
  type MusicHistoryBounds,
  type MusicSong,
  type MusicSongVideo,
  musicHistoryBounds,
} from './_music';

/** The category tags are always stoplisted (they are formats, not song names) — plus any extra. */
function stoplistOf(...extra: string[]): ReadonlySet<string> {
  return new Set(['cover', 'original', 'dance', ...extra].map(normalizeForSearch));
}

/** No alternate spellings. */
const same = (key: string) => key;

/** Build a music video with sensible defaults; `participantIds` defaults to just the host. */
function video(
  overrides: Partial<MusicSongVideo> & Pick<MusicSongVideo, 'videoId'>,
): MusicSongVideo {
  return {
    title: `title-${overrides.videoId}`,
    hostId: 'pekora',
    participantIds: overrides.participantIds ?? [overrides.hostId ?? 'pekora'],
    startedAt: '2026-01-01T00:00:00.000Z',
    durationMin: 4,
    tags: ['cover', 'フォニイ'],
    viewCount: 1000,
    ...overrides,
  };
}

describe('groupMusicSongs', () => {
  it('groups by canonical song key, reusing the #01 stoplist predicate', () => {
    const songs = groupMusicSongs(
      [
        video({ videoId: 'a', hostId: 'pekora', tags: ['cover', 'フォニイ'], viewCount: 100 }),
        // Same song, different width/case spelling → same canonical key.
        video({ videoId: 'b', hostId: 'marine', tags: ['cover', 'ﾌｫﾆｲ'], viewCount: 200 }),
      ],
      stoplistOf(),
      same,
    );

    expect(songs).toHaveLength(1);
    expect(songs[0].songKey).toBe('フォニイ'.normalize('NFKC').toLowerCase());
    expect(songs[0].videoCount).toBe(2);
    expect(songs[0].talentCount).toBe(2);
    expect(songs[0].totalViews).toBe(300);
  });

  it('produces no group for a video whose only extra tag is stoplisted', () => {
    const songs = groupMusicSongs(
      [video({ videoId: 'a', tags: ['cover', '歌ってみた'] })],
      stoplistOf('歌ってみた'),
      same,
    );
    expect(songs).toEqual([]);
  });

  // The page's own rule (`pickSongHero`) is tested with it. This checks that its input is whole.
  it('chooses the picture at the top of the song’s page (#706)', () => {
    const [idol, short] = groupMusicSongs(
      [
        video({ videoId: 's', hostId: 'kanata', durationMin: 1, tags: ['cover', 'アイドル'] }),
        video({
          videoId: 'full',
          hostId: 'kanata',
          startedAt: '2026-02-01T00:00:00.000Z',
          tags: ['cover', 'アイドル'],
        }),
        video({ videoId: 'only', durationMin: 1, tags: ['cover', 'フォニイ'] }),
      ],
      stoplistOf(),
      same,
    );
    expect(idol.art).toEqual({ videoId: 'full', vertical: false });
    expect(short.art).toEqual({ videoId: 'only', vertical: true });
  });

  it('chooses the same picture as the song’s page for every kind of video (#706)', () => {
    const [fuwawa, mococo] = ['fuwawa-abyssgard', 'mococo-abyssgard'];
    const canonical = (key: string) => (key === 'phony' ? 'フォニイ' : key);
    const on = (day: number) => `2026-01-0${day}T00:00:00.000Z`;
    const videos = [
      // The shared channel: a Short by both, then the other owner's own video.
      video({
        videoId: 'a1',
        hostId: fuwawa,
        participantIds: [mococo, fuwawa],
        durationMin: 1,
        tags: ['cover', 'A'],
        startedAt: on(1),
      }),
      video({ videoId: 'a2', hostId: mococo, tags: ['cover', 'A'], startedAt: on(2) }),
      // Two spellings of one song.
      video({ videoId: 'b1', tags: ['cover', 'phony'], startedAt: on(1) }),
      video({ videoId: 'b2', tags: ['original', 'フォニイ'], startedAt: on(2) }),
      // A dance, a karaoke stream and a Short before the original's music video.
      video({ videoId: 'c1', tags: ['dance', 'C'], startedAt: on(1) }),
      video({
        videoId: 'c2',
        tags: ['original', 'singing_stream', 'C'],
        durationMin: 90,
        startedAt: on(2),
      }),
      video({ videoId: 'c3', tags: ['original', 'C'], durationMin: 1, startedAt: on(3) }),
      video({ videoId: 'c4', title: '【MV】C', tags: ['original', 'C'], startedAt: on(4) }),
      video({ videoId: 'd1', tags: ['dance', 'D'], startedAt: on(1) }),
    ];
    const catalog: MusicVideo[] = videos.map(({ videoId, participantIds, ...rest }) => ({
      ...rest,
      id: videoId,
      participantIds: [...participantIds].sort(),
      kind: 'solo',
      likeCount: null,
      commentCount: null,
    }));
    const songs = groupMusicSongs(videos, stoplistOf('singing_stream'), canonical);
    expect(songs).toHaveLength(4);
    for (const { songKey, art } of songs) {
      const hub = collectSongHub(catalog, stoplistOf('singing_stream'), songKey, canonical);
      expect(art, songKey).toEqual(heroArtOf(pickSongHero(hub ? hubVideos(hub) : [])));
    }
  });

  it('counts a cover∩original video once, as an original (ruling D8)', () => {
    const songs = groupMusicSongs(
      [video({ videoId: 'a', tags: ['cover', 'original', 'アイドル'], viewCount: 500 })],
      stoplistOf(),
      same,
    );
    expect(songs).toHaveLength(1);
    expect(songs[0].videoCount).toBe(1);
    expect(songs[0].originalCount).toBe(1);
    expect(songs[0].coverCount).toBe(0);
    expect(songs[0].totalViews).toBe(500);
    expect(songs[0].videos[0].kind).toBe('original');
  });

  it('sums only visible view counts; totalViews is null when every count is hidden', () => {
    const mixed = groupMusicSongs(
      [
        video({ videoId: 'a', tags: ['cover', 'キング'], viewCount: 100 }),
        video({ videoId: 'b', tags: ['cover', 'キング'], viewCount: null }),
      ],
      stoplistOf(),
      same,
    );
    expect(mixed[0].totalViews).toBe(100); // hidden excluded, never coerced to 0

    const allHidden = groupMusicSongs(
      [video({ videoId: 'a', tags: ['cover', 'キング'], viewCount: null })],
      stoplistOf(),
      same,
    );
    expect(allHidden[0].totalViews).toBeNull();
  });

  it('counts distinct talents across all versions (hosts + participants, deduped)', () => {
    const songs = groupMusicSongs(
      [
        video({
          videoId: 'a',
          hostId: 'pekora',
          participantIds: ['pekora', 'marine'],
          tags: ['cover', 'ロキ'],
        }),
        video({
          videoId: 'b',
          hostId: 'marine',
          participantIds: ['marine', 'noel'],
          tags: ['cover', 'ロキ'],
        }),
      ],
      stoplistOf(),
      same,
    );
    // pekora, marine, noel = 3 distinct (marine appears in both, counted once).
    expect(songs[0].talentCount).toBe(3);
  });

  it('picks the most frequent spelling as the display name', () => {
    const songs = groupMusicSongs(
      [
        video({ videoId: 'a', startedAt: '2026-01-01T00:00:00Z', tags: ['cover', 'Phony'] }),
        video({ videoId: 'b', startedAt: '2026-02-01T00:00:00Z', tags: ['cover', 'phony'] }),
        video({ videoId: 'c', startedAt: '2026-03-01T00:00:00Z', tags: ['cover', 'phony'] }),
      ],
      stoplistOf(),
      same,
    );
    // 'phony' (×2) beats 'Phony' (×1) — same canonical key, most-frequent original spelling wins.
    expect(songs[0].displayName).toBe('phony');
  });

  it('breaks a display-name frequency tie toward the earliest carrier', () => {
    const songs = groupMusicSongs(
      [
        video({ videoId: 'a', startedAt: '2026-01-01T00:00:00Z', tags: ['cover', 'KING'] }),
        video({ videoId: 'b', startedAt: '2026-02-01T00:00:00Z', tags: ['cover', 'king'] }),
      ],
      stoplistOf(),
      same,
    );
    // 1–1 tie → the spelling on the chronologically earliest video ('KING') wins.
    expect(songs[0].displayName).toBe('KING');
  });

  it('lets a video with two distinct song tags join both groups (matches the catalog)', () => {
    const songs = groupMusicSongs(
      [video({ videoId: 'a', tags: ['cover', 'メドレーA', 'メドレーB'], viewCount: 50 })],
      stoplistOf(),
      same,
    );
    expect(songs.map((s) => s.songKey).sort()).toEqual(
      ['メドレーA', 'メドレーB'].map((t) => t.normalize('NFKC').toLowerCase()).sort(),
    );
    // The one video contributes to each group once (no intra-group double count).
    for (const song of songs) {
      expect(song.videoCount).toBe(1);
      expect(song.totalViews).toBe(50);
    }
  });

  it('orders groups by descending video count then key (deterministic, idempotent writes)', () => {
    const songs = groupMusicSongs(
      [
        video({ videoId: 'a', tags: ['cover', 'zebra'] }),
        video({ videoId: 'b', tags: ['cover', 'alpha'] }),
        video({ videoId: 'c', tags: ['cover', 'alpha'] }),
      ],
      stoplistOf(),
      same,
    );
    expect(songs.map((s) => s.songKey)).toEqual(['alpha', 'zebra']); // alpha(2) before zebra(1)
    expect(songs[0].videos.map((v) => v.videoId)).toEqual(['b', 'c']); // chronological within a group
  });

  it('returns an empty list for no videos', () => {
    expect(groupMusicSongs([], stoplistOf(), same)).toEqual([]);
  });
});

/** Two history readings `days` apart for one video, gaining `gain` views. */
function series(
  videoId: string,
  day0: string,
  day1: string,
  v0: number,
  v1: number,
): GrowthSample[] {
  return [
    { videoId, capturedAt: day0, viewCount: v0, likeCount: null, commentCount: null },
    { videoId, capturedAt: day1, viewCount: v1, likeCount: null, commentCount: null },
  ];
}

/** A minimal grouped song for ranking tests. */
function song(songKey: string, videoIds: string[], startedAt: string): MusicSong {
  return {
    songKey,
    displayName: songKey,
    videoCount: videoIds.length,
    talentCount: 1,
    totalViews: 1000,
    originalCount: 0,
    coverCount: videoIds.length,
    art: null,
    videos: videoIds.map((videoId) => ({
      videoId,
      hostId: 'pekora',
      kind: 'cover' as const,
      startedAt,
      viewCount: 1000,
    })),
  };
}

describe('groupMusicSongs — dance versions (#189)', () => {
  it('counts a dance version in the group without calling it a sung cover', () => {
    const [song] = groupMusicSongs(
      [
        video({ videoId: 'sung', tags: ['cover', 'フォニイ'] }),
        video({ videoId: 'danced', hostId: 'marine', tags: ['dance', 'フォニイ'] }),
      ],
      stoplistOf(),
      same,
    );

    // The dance version is part of the song's lineage…
    expect(song.videoCount).toBe(2);
    expect(song.talentCount).toBe(2);
    expect(song.videos.map((ref) => ref.kind).sort()).toEqual(['cover', 'dance']);
    // …but the sung counters describe SUNG versions only, so it is in neither.
    expect(song.coverCount).toBe(1);
    expect(song.originalCount).toBe(0);
  });

  it('counts a sung-and-danced version (cover + dance) as the sung cover it is', () => {
    const [song] = groupMusicSongs(
      [video({ videoId: 'both', tags: ['cover', 'dance', 'フォニイ'] })],
      stoplistOf(),
      same,
    );

    expect(song.coverCount).toBe(1);
    expect(song.videos[0].kind).toBe('cover');
  });
});

describe('buildMusicRankings', () => {
  const NOW = '2026-07-19T00:00:00.000Z';

  it('ranks songs (never talents) by 7-day view growth, descending', () => {
    const songs = [
      song('big', ['b1'], '2026-01-01T00:00:00Z'),
      song('small', ['s1'], '2026-01-01T00:00:00Z'),
    ];
    const samplesByVideo = new Map<string, GrowthSample[]>([
      ['b1', series('b1', '2026-07-12T00:00:00Z', '2026-07-19T00:00:00Z', 1000, 6000)], // +5000
      ['s1', series('s1', '2026-07-12T00:00:00Z', '2026-07-19T00:00:00Z', 1000, 1500)], // +500
    ]);

    const { rising7d } = buildMusicRankings({
      songs,
      samplesByVideo,
      observationStart: '2026-06-01T00:00:00Z',
      nowIso: NOW,
    });

    expect(rising7d.map((e) => e.songKey)).toEqual(['big', 'small']);
    expect(rising7d[0].viewsGained).toBe(5000);
    // Songs-only: no talent identifier is present on a ranking entry.
    expect(rising7d[0]).not.toHaveProperty('talentId');
  });

  it('excludes songs with no honest growth (no history, or a non-positive delta)', () => {
    const songs = [
      song('nohist', ['n1'], '2026-01-01T00:00:00Z'),
      song('flat', ['f1'], '2026-01-01T00:00:00Z'),
    ];
    const samplesByVideo = new Map<string, GrowthSample[]>([
      // No entry for n1 → no history at all.
      ['f1', series('f1', '2026-07-12T00:00:00Z', '2026-07-19T00:00:00Z', 1000, 1000)], // +0
    ]);

    const { rising7d, rising30d } = buildMusicRankings({
      songs,
      samplesByVideo,
      observationStart: null,
      nowIso: NOW,
    });
    expect(rising7d).toEqual([]);
    expect(rising30d).toEqual([]);
  });

  it('surfaces new arrivals by debut recency, newest first, and carries observationStart', () => {
    const songs = [
      song('fresh', ['fr1'], '2026-07-15T00:00:00Z'), // within 30d of NOW
      song('recent', ['rc1'], '2026-07-01T00:00:00Z'), // within 30d
      song('old', ['ol1'], '2026-01-01T00:00:00Z'), // > 30d ago
    ];

    const { newArrivals, observationStart } = buildMusicRankings({
      songs,
      samplesByVideo: new Map(),
      observationStart: '2026-06-02T12:00:00Z',
      nowIso: NOW,
    });

    expect(newArrivals.map((e) => e.songKey)).toEqual(['fresh', 'recent']); // 'old' excluded
    expect(observationStart).toBe('2026-06-02T12:00:00Z');
  });

  it('uses the earliest version as a song debut (chronological refs)', () => {
    const s = song('multi', ['v1', 'v2'], '2026-07-16T00:00:00Z');
    // Refs are chrono-sorted by the grouper; debut = videos[0].startedAt.
    const { newArrivals } = buildMusicRankings({
      songs: [s],
      samplesByVideo: new Map(),
      observationStart: null,
      nowIso: NOW,
    });
    expect(newArrivals[0].startedAt).toBe('2026-07-16T00:00:00Z');
  });

  it('caps each board at the top-N', () => {
    const songs = Array.from({ length: DEFAULT_TOP_N + 5 }, (_, i) =>
      song(`s${String(i).padStart(2, '0')}`, [`v${i}`], '2026-07-18T00:00:00Z'),
    );
    const { newArrivals } = buildMusicRankings(
      { songs, samplesByVideo: new Map(), observationStart: null, nowIso: NOW },
      { topN: DEFAULT_TOP_N },
    );
    expect(newArrivals).toHaveLength(DEFAULT_TOP_N);
  });

  it('returns empty boards for empty inputs (the pre-history reality)', () => {
    const payload = buildMusicRankings({
      songs: [],
      samplesByVideo: new Map(),
      observationStart: null,
      nowIso: NOW,
    });
    expect(payload).toMatchObject({
      metric: 'music_rankings',
      rising7d: [],
      rising30d: [],
      newArrivals: [],
      observationStart: null,
      topN: DEFAULT_TOP_N,
      newArrivalWindowDays: DEFAULT_NEW_ARRIVAL_DAYS,
    });
  });
});

describe('buildMusicRankings — videos first read late (#411, #364)', () => {
  const NOW = '2026-12-01T12:00:00.000Z';
  const OLD = '2025-01-01T00:00:00Z';

  /** One reading of one video's view count. */
  const at = (videoId: string, capturedAt: string, views: number | null): GrowthSample => ({
    videoId,
    capturedAt,
    viewCount: views,
    likeCount: null,
    commentCount: null,
  });

  /** A song whose versions were published at the given times. */
  function songOf(versions: Record<string, string>): MusicSong {
    const videos = Object.entries(versions).map(([videoId, startedAt]) => ({
      videoId,
      hostId: 'pekora',
      kind: 'cover' as const,
      startedAt,
      viewCount: null,
    }));
    return { ...song('s', [], OLD), videos, videoCount: videos.length };
  }

  /** Every UTC day from `from` to `to`, both included (the days the sweep ran). */
  function daysBetween(from: string, to: string): string[] {
    const days: string[] = [];
    const end = Date.parse(`${to}T00:00:00Z`);
    for (let t = Date.parse(`${from}T00:00:00Z`); t <= end; t += 86_400_000) {
      days.push(new Date(t).toISOString().slice(0, 10));
    }
    return days;
  }

  function rank(
    versions: Record<string, string>,
    samples: GrowthSample[],
    extra: { sweepDays?: string[]; measuredAt?: string } = {},
  ) {
    const samplesByVideo = new Map<string, GrowthSample[]>();
    for (const s of samples) {
      samplesByVideo.set(s.videoId, [...(samplesByVideo.get(s.videoId) ?? []), s]);
    }
    return buildMusicRankings({
      songs: [songOf(versions)],
      samplesByVideo,
      observationStart: null,
      nowIso: NOW,
      ...extra,
    });
  }

  // The three inputs of #364 (made-up values, a 7-day window, no DB).
  const A = [
    at('a', '2026-11-29T03:00:00Z', 1_000_000),
    at('a', '2026-12-01T03:00:00Z', 1_010_000),
  ];

  it('counts what video A gained (the first input of #364)', () => {
    expect(rank({ a: OLD }, A).rising7d[0].viewsGained).toBe(10_000);
  });

  it('does not count the views an old video had before its first reading', () => {
    // B is first read on 12/1 (its earlier rows outside the scan): 510,100 before #411.
    const samples = [...A, at('b', '2026-12-01T03:00:00Z', 500_100)];
    const { rising7d, rising30d } = rank({ a: OLD, b: OLD }, samples);
    expect(rising7d[0].viewsGained).toBe(10_000);
    expect(rising30d[0].viewsGained).toBe(10_000);
    // What B gained after its first reading still counts.
    const later = [...samples, at('b', '2026-12-01T15:00:00Z', 500_150)];
    expect(rank({ a: OLD, b: OLD }, later).rising7d[0].viewsGained).toBe(10_050);
  });

  it('counts from the earlier reading when there is one (the row before the scan)', () => {
    const samples = [
      ...A,
      at('b', '2026-10-25T03:00:00Z', 500_000),
      at('b', '2026-12-01T03:00:00Z', 500_100),
    ];
    // B's 12/1 reading counts from its 10/25 row, carried to the window's first day (11/29).
    const { rising7d } = rank({ a: OLD, b: OLD }, samples, {
      sweepDays: [
        ...daysBetween('2026-10-20', '2026-10-25'),
        ...daysBetween('2026-11-29', '2026-12-01'),
      ],
    });
    expect(rising7d[0].viewsGained).toBe(10_100);
  });

  it('counts every view of a version published inside the window', () => {
    const samples = [
      at('a', '2026-11-20T03:00:00Z', 1_000_000),
      at('a', '2026-11-29T03:00:00Z', 1_005_000),
      at('a', '2026-12-01T03:00:00Z', 1_010_000),
      at('new', '2026-11-30T03:00:00Z', 40_000),
      at('new', '2026-12-01T03:00:00Z', 50_000),
    ];
    const { rising7d } = rank({ a: OLD, new: '2026-11-28T10:00:00Z' }, samples, {
      sweepDays: daysBetween('2026-11-15', '2026-12-01'),
    });
    expect(rising7d[0].viewsGained).toBe(60_000);
  });

  it('counts a song whose only version is new from its first reading (unchanged)', () => {
    const samples = [
      at('n', '2026-11-30T03:00:00Z', 40_000),
      at('n', '2026-12-01T03:00:00Z', 50_000),
    ];
    expect(rank({ n: '2026-11-29T10:00:00Z' }, samples).rising7d[0].viewsGained).toBe(10_000);
  });

  it('leaves a version whose views are hidden out of the sum', () => {
    const samples = [
      ...A,
      at('hidden', '2026-11-25T03:00:00Z', null),
      at('hidden', '2026-12-01T03:00:00Z', null),
    ];
    expect(rank({ a: OLD, hidden: OLD }, samples).rising7d[0].viewsGained).toBe(10_000);
  });

  it('measures the 7- and 30-day windows from the days 7 and 30 days before the last sweep', () => {
    const samples = [
      at('a', '2026-10-31T03:00:00Z', 900),
      at('a', '2026-11-01T03:00:00Z', 1_000),
      at('a', '2026-11-24T03:00:00Z', 1_100),
      at('a', '2026-12-01T03:00:00Z', 1_300),
    ];
    const { rising7d, rising30d } = rank({ a: OLD }, samples, {
      sweepDays: daysBetween('2026-10-25', '2026-12-01'),
    });
    expect(rising7d[0]).toMatchObject({ viewsGained: 200, spanDays: 7 });
    expect(rising30d[0]).toMatchObject({ viewsGained: 300, spanDays: 30 });
  });

  it('starts a window on the carried count when nothing changed on its first day', () => {
    // No reading on 11/24 or 11/1: the counts of 11/20 and 10/20 carry to them.
    const samples = [
      at('a', '2026-10-20T03:00:00Z', 1_000),
      at('a', '2026-11-20T03:00:00Z', 1_500),
      at('a', '2026-11-27T03:00:00Z', 1_600),
      at('a', '2026-12-01T03:00:00Z', 1_700),
    ];
    const { rising7d, rising30d } = rank({ a: OLD }, samples, {
      sweepDays: daysBetween('2026-10-20', '2026-12-01'),
    });
    expect(rising7d[0].viewsGained).toBe(200);
    expect(rising30d[0].viewsGained).toBe(700);
  });

  it('keeps a song that stopped growing off the 7-day board, but on the 30-day one', () => {
    const samples = [
      at('a', '2026-11-01T03:00:00Z', 1_000),
      at('a', '2026-11-20T03:00:00Z', 1_500),
    ];
    const { rising7d, rising30d } = rank({ a: OLD }, samples, {
      sweepDays: daysBetween('2026-10-25', '2026-12-01'),
    });
    expect(rising7d).toEqual([]);
    expect(rising30d[0].viewsGained).toBe(500);
  });

  it('ends the windows on the day the sweep last measured the music slice', () => {
    const samples = [
      at('a', '2026-11-24T03:00:00Z', 1_000),
      at('a', '2026-11-25T03:00:00Z', 1_050),
      at('a', '2026-12-01T03:00:00Z', 1_200),
    ];
    // A sweep day after the last measurement (a sweep still running) is not the board's today.
    const sweepDays = daysBetween('2026-11-20', '2026-12-02');
    const measuredAt = '2026-12-01T05:00:00Z';
    expect(rank({ a: OLD }, samples, { sweepDays, measuredAt }).rising7d[0]).toMatchObject({
      viewsGained: 200,
      spanDays: 7,
    });
    // Without it, the window runs to 12/2 and starts on 11/25.
    expect(rank({ a: OLD }, samples, { sweepDays }).rising7d[0].viewsGained).toBe(150);
  });

  it('does not put a song the sweep stopped reading in October on the December boards', () => {
    // Its only version debuted in October, then went private: no reading after 10/5.
    const samples = [
      at('gone', '2026-10-01T03:00:00Z', 1_000),
      at('gone', '2026-10-05T03:00:00Z', 50_000),
    ];
    const { rising7d, rising30d } = rank({ gone: '2026-09-30T12:00:00Z' }, samples, {
      sweepDays: daysBetween('2026-10-01', '2026-12-01'),
      measuredAt: '2026-12-01T05:00:00Z',
    });
    expect(rising7d).toEqual([]);
    expect(rising30d).toEqual([]);
  });

  it('counts a version not read inside the window as 0, next to one that grew', () => {
    const samples = [
      ...A,
      at('gone', '2026-10-01T03:00:00Z', 1_000),
      at('gone', '2026-10-05T03:00:00Z', 50_000),
    ];
    const { rising7d, rising30d } = rank({ a: OLD, gone: '2026-09-30T12:00:00Z' }, samples, {
      sweepDays: daysBetween('2026-10-01', '2026-12-01'),
      measuredAt: '2026-12-01T05:00:00Z',
    });
    expect(rising7d[0]).toMatchObject({ viewsGained: 10_000, spanDays: 7 });
    expect(rising30d[0]).toMatchObject({ viewsGained: 10_000, spanDays: 30 });
  });

  it('keeps the reading that opens the window, however many readings follow it', () => {
    // Four readings a day for 35 days (140 rows): the 30-day window opens on 11/1's last count.
    const samples: GrowthSample[] = [at('a', '2026-09-01T03:00:00Z', 0)];
    let views = 100_000;
    for (const day of daysBetween('2026-10-28', '2026-12-01')) {
      for (const hour of ['00', '06', '12', '18']) {
        views += 10;
        samples.push(at('a', `${day}T${hour}:00:00Z`, views));
      }
    }
    const { rising30d } = rank({ a: OLD }, samples, {
      sweepDays: daysBetween('2026-10-28', '2026-12-01'),
      measuredAt: '2026-12-01T18:30:00Z',
    });
    // 30 days × 4 readings × 10 views, not counted from the 9/1 row.
    expect(rising30d[0]).toMatchObject({ viewsGained: 1_200, spanDays: 30 });
  });

  it('ignores readings after the measurement, so every song ends on the same day', () => {
    // A sweep wrote 12/2 rows for some videos after the job read the measurement (12/1).
    const samples = [
      at('x', '2026-11-24T03:00:00Z', 1_000),
      at('x', '2026-12-01T03:00:00Z', 1_100),
      at('x', '2026-12-02T03:00:00Z', 1_500),
      at('y', '2026-11-24T03:00:00Z', 2_000),
      at('y', '2026-12-01T03:00:00Z', 2_050),
    ];
    const samplesByVideo = new Map<string, GrowthSample[]>();
    for (const s of samples) {
      samplesByVideo.set(s.videoId, [...(samplesByVideo.get(s.videoId) ?? []), s]);
    }
    const songs = [
      { ...songOf({ x: OLD }), songKey: 'x' },
      { ...songOf({ y: OLD }), songKey: 'y' },
    ];
    const { rising7d } = buildMusicRankings({
      songs,
      samplesByVideo,
      observationStart: null,
      nowIso: NOW,
      sweepDays: daysBetween('2026-11-20', '2026-12-02'),
      measuredAt: '2026-12-01T05:00:00Z',
    });
    expect(rising7d.map((e) => [e.songKey, e.viewsGained, e.spanDays])).toEqual([
      ['x', 100, 7],
      ['y', 50, 7],
    ]);
  });

  it("ends every window on the measurement's day even if the sweep days were read before it", () => {
    const samples = [
      at('y', '2026-11-23T03:00:00Z', 2_000),
      at('y', '2026-11-24T03:00:00Z', 2_010),
      at('y', '2026-11-28T03:00:00Z', 2_050),
    ];
    const { rising7d } = rank({ y: OLD }, samples, {
      sweepDays: daysBetween('2026-11-20', '2026-11-30'),
      measuredAt: '2026-12-01T05:00:00Z',
    });
    // 11/24 → 12/1, not 11/23 → 11/30.
    expect(rising7d[0]).toMatchObject({ viewsGained: 40, spanDays: 7 });
  });

  describe('with the run log (#412)', () => {
    // The last run (12/1) stopped partway: it read x (changed) but not y. Only 11/20–11/30
    // had a complete run, and the log starts on 11/20.
    const samples = [
      at('x', '2026-11-23T03:00:00Z', 1_000),
      at('x', '2026-11-30T03:00:00Z', 1_100),
      at('x', '2026-12-01T03:00:00Z', 1_500),
      at('y', '2026-11-23T03:00:00Z', 2_000),
      at('y', '2026-11-30T03:00:00Z', 2_050),
    ];
    const songs = [
      { ...songOf({ x: OLD }), songKey: 'x' },
      { ...songOf({ y: OLD }), songKey: 'y' },
    ];
    const samplesByVideo = new Map<string, GrowthSample[]>();
    for (const s of samples) {
      samplesByVideo.set(s.videoId, [...(samplesByVideo.get(s.videoId) ?? []), s]);
    }
    const board = (sweepDays: string[], sweepDaysOnlyFrom?: string) =>
      buildMusicRankings({
        songs,
        samplesByVideo,
        observationStart: null,
        nowIso: NOW,
        sweepDays,
        measuredAt: '2026-12-01T05:00:00Z',
        sweepDaysOnlyFrom,
      }).rising7d.map((e) => [e.songKey, e.viewsGained, e.spanDays]);

    it('treats a day with only a stopped run the same for songs with and without rows', () => {
      // Without the log, 12/1 is a point: x gets the stopped run's reading, y does not.
      expect(board(daysBetween('2026-11-20', '2026-11-30'))).toEqual([
        ['x', 500, 7],
        ['y', 50, 7],
      ]);
      // With it, every song's windows end on the last complete run's day.
      expect(board(daysBetween('2026-11-20', '2026-11-30'), '2026-11-20')).toEqual([
        ['x', 100, 7],
        ['y', 50, 7],
      ]);
    });

    it("ends on the measurement's day when a complete run finished on it", () => {
      expect(board(daysBetween('2026-11-20', '2026-12-01'), '2026-11-20')).toEqual([
        ['x', 500, 7],
        ['y', 50, 7],
      ]);
    });
  });
});

describe('musicHistoryBounds (#411)', () => {
  /** What the job's history read returns for one video: every row in the scan + the row before. */
  function read(rows: GrowthSample[], bounds: MusicHistoryBounds): GrowthSample[] {
    const inScan = rows.filter(
      (r) => r.capturedAt >= bounds.since && r.capturedAt <= bounds.cutoff,
    );
    const before = rows.filter(
      (r) =>
        r.capturedAt < bounds.since && r.capturedAt >= bounds.baseSince && r.viewCount !== null,
    );
    return [...before.slice(-1), ...inScan];
  }
  const row = (capturedAt: string, views: number): GrowthSample => ({
    videoId: 'a',
    capturedAt,
    viewCount: views,
    likeCount: null,
    commentCount: null,
  });
  const RUN = '2026-12-11T00:00:00.000Z';

  it('counts back from the measurement, not from the job run', () => {
    expect(musicHistoryBounds('2026-12-01T05:00:00.000Z', RUN)).toEqual({
      cutoff: '2026-12-01T05:00:00.000Z',
      since: '2026-10-27T05:00:00.000Z',
      baseSince: '2026-07-29T05:00:00.000Z',
    });
  });

  it('counts back from the job run when nothing was measured yet', () => {
    expect(musicHistoryBounds(null, RUN).cutoff).toBe(RUN);
  });

  it('keeps the 30-day gain when the sweep has been off for 10 days', () => {
    // Last sweep 12/1, job on 12/11: the 30-day window opens on 11/1.
    const rows = [
      row('2026-11-01T03:00:00.000Z', 100),
      row('2026-11-05T03:00:00.000Z', 200),
      row('2026-12-01T03:00:00.000Z', 300),
    ];
    const measuredAt = '2026-12-01T05:00:00.000Z';
    const sweepDays: string[] = [];
    for (let day = 1; day <= 30; day += 1)
      sweepDays.push(`2026-11-${String(day).padStart(2, '0')}`);
    sweepDays.push('2026-12-01');
    const rising30d = (bounds: MusicHistoryBounds) =>
      buildMusicRankings({
        songs: [song('s', ['a'], '2025-01-01T00:00:00Z')],
        samplesByVideo: new Map([['a', read(rows, bounds)]]),
        observationStart: null,
        nowIso: RUN,
        sweepDays,
        measuredAt,
      }).rising30d;
    expect(rising30d(musicHistoryBounds(measuredAt, RUN))[0]).toMatchObject({
      viewsGained: 200,
      spanDays: 30,
    });
    // Counted back from the run (12/11), the scan starts on 11/6 and the window from 11/5's 200.
    expect(rising30d(musicHistoryBounds(null, RUN))[0].viewsGained).toBe(100);
  });
});
