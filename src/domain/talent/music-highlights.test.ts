import { describe, expect, it } from 'vitest';

import { buildOshiTop } from '../song/oshi-song-top';
import { isDance, listSongs, type MusicFilter, type MusicVideo } from '../video/music';
import { musicHrefAt } from '../video/video-url';
import { buildMusicHighlights } from './music-highlights';
import { activeTab, buildSongSteps, parseTalentMusicParams, splitMusicTabs } from './talent-music';

const video = (id: string, day: number, over: Partial<MusicVideo> = {}): MusicVideo => ({
  id,
  title: id,
  hostId: 'me',
  participantIds: ['me'],
  startedAt: `2024-01-${String(day).padStart(2, '0')}T00:00:00.000Z`,
  durationMin: 4,
  kind: 'solo',
  tags: ['cover'],
  viewCount: 100,
  likeCount: null,
  commentCount: null,
  ...over,
});
const ids = (list: readonly { id: string }[]) => list.map((v) => v.id);

describe('buildMusicHighlights', () => {
  it('ranks only songs with a known view count, without Shorts, karaoke or dance', () => {
    const { top, songsFilter } = buildMusicHighlights(
      [
        video('low', 1, { viewCount: 1 }),
        video('high', 2, { viewCount: 9 }),
        video('hidden', 3, { viewCount: null }),
        video('short', 4, { durationMin: 1, viewCount: 99 }),
        video('karaoke', 5, { durationMin: 90, viewCount: 99 }),
        video('dance', 6, { title: '踊ってみた', viewCount: 99 }),
      ],
      'me',
    );
    expect(ids(top)).toEqual(['high', 'low']);
    expect(songsFilter).toEqual({});
  });

  it('lists the newest originals, without Shorts', () => {
    const original = (id: string, day: number, over = {}) =>
      video(id, day, { tags: ['original'], ...over });
    const { originals } = buildMusicHighlights(
      [1, 2, 3, 4, 5]
        .map((day) => original(`o${day}`, day))
        .concat(original('short', 9, { durationMin: 1 }), video('cover', 8)),
      'me',
    );
    expect(ids(originals)).toEqual(['o5', 'o4', 'o3', 'o2']);
  });

  it('shows two vertical pictures from their own channel, newest first', () => {
    const short = (id: string, day: number, hostId = 'me') =>
      video(id, day, { durationMin: 1, hostId });
    const { art } = buildMusicHighlights(
      [short('s1', 1), short('s2', 2), short('s3', 3), short('guest', 9, 'x'), video('wide', 8)],
      'me',
    );
    expect(art).toEqual([
      { videoId: 's3', vertical: true },
      { videoId: 's2', vertical: true },
    ]);
  });

  it('falls back to one landscape picture, then none', () => {
    const wide = [video('w1', 1), video('w2', 2)];
    expect(buildMusicHighlights(wide, 'me').art).toEqual([{ videoId: 'w2', vertical: false }]);
    expect(buildMusicHighlights([video('guest', 1, { hostId: 'x' })], 'me').art).toEqual([]);
    expect(buildMusicHighlights([], 'me')).toEqual({
      songsFilter: null,
      top: [],
      originals: [],
      near: [],
      art: [],
      singing: { songs: 0, shorts: 0, karaoke: 0 },
      karaoke: [],
    });
  });

  const song = {};
  const short = { durationMin: 1 };
  const karaoke = { durationMin: 90 };
  const karaokeShort = { title: '歌枠', durationMin: 1, tags: ['cover', 'singing_stream'] };
  const dance = { title: '踊ってみた' };
  const danceShort = { title: '踊ってみた', durationMin: 1 };

  it.each<[string, Partial<MusicVideo>[], MusicFilter | null]>([
    ['a normal song', [song], {}],
    ['a normal song among everything else', [karaokeShort, karaoke, short, song], {}],
    ['only Shorts', [short], { shorts: 'include' }],
    ['only karaoke', [karaoke], { karaoke: true }],
    ['only karaoke Shorts', [karaokeShort], { shorts: 'include', karaoke: true }],
    ['Shorts and karaoke', [karaoke, short], { shorts: 'include' }],
    ['karaoke and karaoke Shorts', [karaokeShort, karaoke], { karaoke: true }],
    // The default view isn't empty here, but holds no song.
    ['a dance cover and a Short', [dance, short], { shorts: 'include' }],
    ['a dance Short and karaoke', [danceShort, karaoke], { karaoke: true }],
    ['only dance covers', [dance, danceShort], null],
    ['nothing', [], null],
  ])('links to a view that lists a song: %s', (_, overs, expected) => {
    const videos = overs.map((over, i) => video(`v${i}`, i + 1, over));
    const { songsFilter } = buildMusicHighlights(videos, 'me');
    expect(songsFilter).toEqual(expected);
    if (songsFilter) {
      // What the music page itself does with the URL this filter becomes: it opens a
      // tab that lists something other than a dance cover.
      const query = new URL(musicHrefAt('https://x.test/music', songsFilter)).searchParams;
      const tabs = splitMusicTabs(videos);
      const tab = activeTab(tabs, parseTalentMusicParams(Object.fromEntries(query)).tab);
      expect(tabs[tab].some((v) => !isDance(v))).toBe(true);
    }
  });

  it('leaves out a video tagged only as dance, but keeps one tagged as sung too', () => {
    const { top } = buildMusicHighlights(
      [video('dance', 1, { tags: ['dance'] }), video('both', 2, { tags: ['dance', 'cover'] })],
      'me',
    );
    expect(ids(top)).toEqual(['both']);
  });

  it('agrees with the song steps on their music page', () => {
    const videos = [
      video('dance', 1, { title: '踊ってみた', viewCount: 999 }),
      video('tagged', 2, { tags: ['dance'], viewCount: 998 }),
      video('second', 3, { viewCount: 10 }),
      video('first', 4, { viewCount: 20 }),
    ];
    const songs = listSongs(videos);
    const top5 = buildOshiTop(songs).map((row) => row.video.id);
    expect(top5).toEqual(['first', 'second']);
    expect(ids(buildMusicHighlights(videos, 'me').top)).toEqual(top5);

    const [debut] = buildSongSteps(songs);
    expect(debut.video.id).toBe('second');
    expect(debut.kinds).toContain('debut');
    // The dances have their own tab.
    expect(ids(splitMusicTabs(videos).dance)).toEqual(['dance', 'tagged']);
  });

  it('leaves karaoke and dance out of the originals too', () => {
    const { originals } = buildMusicHighlights(
      [
        video('karaoke', 1, { tags: ['original'], durationMin: 90 }),
        video('dance', 2, { tags: ['original'], title: '踊ってみた' }),
        video('song', 3, { tags: ['original'] }),
      ],
      'me',
    );
    expect(ids(originals)).toEqual(['song']);
  });

  it('lists up to three songs close to a milestone, closest first, none shown twice (#432)', () => {
    const { top, near } = buildMusicHighlights(
      [
        // The three most viewed fill `top`, close or not.
        video('t1', 1, { viewCount: 190_000_000 }),
        video('t2', 2, { viewCount: 67_000_000 }),
        video('t3', 3, { viewCount: 57_000_000 }),
        video('kirei', 4, { viewCount: 9_985_000 }), // 98.5% of the way to 1,000万
        video('chatter', 5, { viewCount: 4_972_000 }), // 97.2% to 500万
        video('tsuki', 6, { viewCount: 4_971_000 }), // 97.1% to 500万
        video('far', 7, { viewCount: 1_437_000 }), // 44% to 200万
        video('fourth', 8, { viewCount: 460_000 }), // 90% to 50万
        video('hidden', 9, { viewCount: null }),
        video('short', 10, { durationMin: 1, viewCount: 99_000 }),
      ],
      'me',
    );
    expect(ids(top)).toEqual(['t1', 't2', 't3']);
    expect(ids(near)).toEqual(['kirei', 'chatter', 'tsuki']);
  });

  it('has no songs close to a milestone when none is', () => {
    expect(buildMusicHighlights([video('far', 1, { viewCount: 1_437_000 })], 'me').near).toEqual(
      [],
    );
  });
});

describe("what they sing, by the music page's tabs (#427)", () => {
  it('counts a long cover as karaoke, a karaoke Short as a Short, and a dance Short as neither', () => {
    const { singing, karaoke } = buildMusicHighlights(
      [
        video('song', 1),
        video('long-cover', 2, { durationMin: 90 }),
        video('karaoke-short', 3, { durationMin: 1, tags: ['cover', 'singing_stream'] }),
        video('dance-short', 4, { title: '踊ってみた', durationMin: 1 }),
      ],
      'me',
    );
    expect(singing).toEqual({ songs: 1, shorts: 1, karaoke: 1 });
    expect(karaoke).toEqual([
      {
        id: 'long-cover',
        title: 'long-cover',
        startedAt: '2024-01-02T00:00:00.000Z',
        durationMin: 90,
        viewCount: 100,
      },
    ]);
  });

  it('agrees with the music page on every video', () => {
    const videos = [
      video('song', 1),
      video('long', 2, { durationMin: 90 }),
      video('short', 3, { durationMin: 1 }),
      video('karaoke', 4, { tags: ['cover', 'singing_stream'], durationMin: 30 }),
    ];
    const tabs = splitMusicTabs(videos);
    const { singing } = buildMusicHighlights(videos, 'me');
    expect(singing).toEqual({
      songs: tabs.songs.length,
      shorts: tabs.shorts.length,
      karaoke: tabs.karaoke.length,
    });
  });

  it('keeps the newest four karaoke streams', () => {
    const { singing, karaoke } = buildMusicHighlights(
      [1, 2, 3, 4, 5].map((day) => video(`k${day}`, day, { durationMin: 90 })),
      'me',
    );
    expect(singing.karaoke).toBe(5);
    expect(ids(karaoke)).toEqual(['k5', 'k4', 'k3', 'k2']);
  });
});
