/**
 * Every count, list and link must agree with the song page about a song with
 * several spellings (#308). Uses the real alias seed, as the pages do.
 */
import { describe, expect, it } from 'vitest';

import { primarySongKeyOf } from '@/domain/song/cover-counts';
import { collectSongHub } from '@/domain/song/song-hub';
import { songKeyFromTag } from '@/domain/song/song-key';
import { pioneerOf } from '@/domain/song/song-lineage';
import { buildPassedDownRows, passedDownSongs } from '@/domain/song/song-ranking';
import { searchSongKeys, videoIdsOfSongs } from '@/domain/song/song-search';
import { buildStageSongs } from '@/domain/song/song-stage';
import { groupSongs } from '@/domain/song/song-tags';
import { currentRisingSongs, hasOldSongKeys, mergeStoredSongs } from '@/domain/song/stored-songs';
import {
  buildFacetCounts,
  buildSongTagStoplist,
  filterMusicItems,
  type MusicVideo,
} from '@/domain/video/music';
import { buildMusicRankings, groupMusicSongs } from '@/scripts/_music';

import { canonicalTagForSongKey as canonical, SYNONYM_GROUPS } from './tags';

const KEY = 'フォニイ';
const STOP = buildSongTagStoplist({ categories: ['cover', 'original', 'dance'], roster: [] });

const video = (id: string, hostId: string, day: number, ...songs: string[]): MusicVideo => ({
  id,
  title: id,
  hostId,
  participantIds: [hostId],
  startedAt: `2024-01-0${day}T00:00:00.000Z`,
  durationMin: 4,
  kind: 'solo',
  tags: ['cover', ...songs],
  viewCount: 10,
  likeCount: null,
  commentCount: null,
});

const groupsOf = (videos: MusicVideo[], stop: ReadonlySet<string> = STOP) =>
  groupSongs(videos, stop, canonical);
const countsOf = (videos: MusicVideo[], stop = STOP) =>
  [...groupsOf(videos, stop)].map(([key, group]) => [key, group.videos.length]);
const passedDown = (videos: MusicVideo[]) =>
  buildPassedDownRows(passedDownSongs(groupsOf(videos), STOP, canonical));

const CASES = {
  'both spellings, one video with both': [
    video('v1', 'a', 1, 'Phony'),
    video('v2', 'b', 2, 'フォニイ'),
    video('v3', 'b', 3, 'フォニィ', 'フォニイ'),
  ],
  'only alternate spellings': [
    video('v1', 'a', 1, 'Phony'),
    video('v2', 'b', 2, 'フォニィ'),
    video('v3', 'b', 3, 'phony', 'フォニィ'),
  ],
};

describe.each(Object.entries(CASES))('%s', (_name, videos) => {
  it('song page: every video and person once, under the official name', () => {
    const hub = collectSongHub(videos, STOP, KEY, canonical);
    expect(hub?.covers.map((v) => v.id)).toEqual(['v1', 'v2', 'v3']);
    expect(hub?.talentCount).toBe(2);
    expect(hub?.displayName).toBe('フォニイ');
    expect(pioneerOf(hub?.covers ?? [])?.id).toBe('v1');
  });

  it('home stage', () => {
    const songs = buildStageSongs(groupsOf(videos), STOP, 4, canonical);
    expect(songs).toHaveLength(1);
    expect(songs[0]).toMatchObject({
      songKey: KEY,
      displayName: 'フォニイ',
      videoCount: 3,
      talentCount: 2,
    });
  });

  it('video cards', () => {
    expect(countsOf(videos)).toEqual([[KEY, 3]]);
    for (const v of videos) expect(primarySongKeyOf(v, STOP, canonical)).toBe(KEY);
  });

  it('search: the song, its videos and the filter counts, by any spelling', () => {
    const groups = groupsOf(videos);
    for (const q of ['フォニイ', 'Phony', 'phon']) {
      const keys = searchSongKeys(q, groups, canonical);
      expect(keys).toEqual([KEY]);
      const ids = videoIdsOfSongs(groups, keys);
      expect(filterMusicItems(videos, { q }, [], ids)).toEqual(videos);
      expect(buildFacetCounts(videos, { q }, [], ids).type.cover).toBe(3);
      // One talent's page: only their own videos.
      const own = videos.filter((v) => v.hostId === 'b');
      expect(filterMusicItems(own, { q }, [], ids)).toEqual(own);
      expect(buildFacetCounts(own, { q }, [], ids).type.cover).toBe(2);
      // The other filters still apply.
      expect(filterMusicItems(videos, { q, types: ['original'] }, [], ids)).toEqual([]);
    }
  });

  it('passed down', () => {
    expect(passedDown(videos)).toEqual([
      {
        songKey: KEY,
        displayName: 'フォニイ',
        videoCount: 3,
        talentCount: 2,
        singerIds: ['a', 'b'],
      },
    ]);
  });

  it('nightly rows and rankings', () => {
    const rows = groupMusicSongs(
      videos.map(({ id, ...rest }) => ({ ...rest, videoId: id })),
      STOP,
      canonical,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      songKey: KEY,
      displayName: 'フォニイ',
      videoCount: 3,
      talentCount: 2,
      totalViews: 30,
    });
    const { newArrivals } = buildMusicRankings({
      songs: rows,
      samplesByVideo: new Map(),
      observationStart: null,
      nowIso: '2024-01-10T00:00:00.000Z',
    });
    expect(newArrivals.map((entry) => entry.songKey)).toEqual([KEY]);
  });

  it('song list, when its rows still have the old keys', () => {
    const row = (songKey: string, videoCount: number) => ({
      songKey,
      displayName: songKey,
      videoCount,
      talentCount: 1,
      art: null,
    });
    // What the old job stored: one row per spelling.
    const old = [...groupSongs(videos, STOP, (key) => key)].map(([key, group]) =>
      row(key, group.videos.length),
    );
    const other = row('other', 2);
    expect(hasOldSongKeys([...old, other], canonical)).toBe(true);
    expect(mergeStoredSongs([other, ...old], groupsOf(videos), STOP, canonical)).toEqual([
      {
        songKey: KEY,
        displayName: 'フォニイ',
        videoCount: 3,
        talentCount: 2,
        art: { videoId: 'v1', vertical: false },
      },
      other,
    ]);
  });
});

describe('search, next to songs with similar names', () => {
  const videos = [
    video('idol', 'a', 1, 'アイドル'),
    video('royal', 'a', 1, '王道アイドル'),
    video('warrior', 'a', 1, 'アイドル戦士'),
    video('parody', 'a', 1, 'Minecraft Parody'),
    video('phony', 'a', 1, 'Phony'),
    video('フォニイ', 'a', 1, 'フォニイ'),
    video('odo', 'a', 1, 'Odo Rupu'),
    video('オドループ', 'a', 1, 'オドループ'),
    video('v-love', 'a', 1, 'Love Story'),
    video('v-lovely', 'a', 1, 'Lovely'),
    video('v-err', 'a', 1, '-ERROR'),
    video('v-terror', 'a', 1, 'Terror'),
    video('v-iris', 'a', 1, 'IRIS OUT'),
  ];

  it.each([
    // A converted spelling finds only the song with that whole name.
    ['IDOL', ['アイドル'], ['idol']],
    ['mc', [], []],
    // Typed text also matches parts of names.
    ['アイドル', ['アイドル', 'アイドル戦士', '王道アイドル'], ['idol', 'royal', 'warrior']],
    ['minecraft', ['minecraft-parody'], ['parody']],
    ['Phony', ['フォニイ'], ['phony', 'フォニイ']],
    ['フォニイ', ['フォニイ'], ['phony', 'フォニイ']],
    ['Odo Rupu', ['オドループ'], ['odo', 'オドループ']],
    ['オドループ', ['オドループ'], ['odo', 'オドループ']],
    // Part of any spelling finds the whole song, but no other song.
    ['phon', ['フォニイ'], ['phony', 'フォニイ']],
    // Keys have no hyphens at the ends, so these match whole names only.
    ['love-', [], []],
    ['-ERROR', ['error'], ['v-err']],
    ['iris-out', ['iris-out'], ['v-iris']],
  ])('%s: the songs, their videos and the filter counts', (q, songs, ids) => {
    const groups = groupsOf(videos);
    const keys = searchSongKeys(q, groups, canonical);
    expect.soft(keys).toEqual(songs);
    const songVideoIds = videoIdsOfSongs(groups, keys);
    const found = filterMusicItems(videos, { q }, [], songVideoIds);
    expect.soft(found.map(({ id }) => id)).toEqual(ids);
    const { type } = buildFacetCounts(videos, { q }, [], songVideoIds);
    expect.soft(type).toEqual({ cover: ids.length, original: 0 });
  });
});

describe('stored rows', () => {
  it('are left alone when every key is current', () => {
    const rows = [{ songKey: 'b', displayName: 'B', videoCount: 1, talentCount: 1, art: null }];
    expect(hasOldSongKeys(rows, canonical)).toBe(false);
    expect(mergeStoredSongs(rows, new Map(), STOP, canonical)).toEqual(rows);
  });

  it('drop an old key whose song has no videos left, so no link is dead', () => {
    const rows = [
      { songKey: 'phony', displayName: 'Phony', videoCount: 1, talentCount: 1, art: null },
    ];
    expect(mergeStoredSongs(rows, new Map(), STOP, canonical)).toEqual([]);
  });

  // `music_songs` is a nightly snapshot: new videos wait for the next run,
  // whichever spelling they use.
  it('wait for the next run to count a new video, also under an alternate spelling', () => {
    const rows = [{ songKey: KEY, displayName: KEY, videoCount: 1, talentCount: 1, art: null }];
    const videos = [video('v1', 'a', 1, KEY), video('v2', 'b', 2, 'Phony')];
    expect(hasOldSongKeys(rows, canonical)).toBe(false);
    expect(mergeStoredSongs(rows, groupsOf(videos), STOP, canonical)).toEqual(rows);
  });
});

describe('rising songs', () => {
  const entry = (songKey: string, viewsGained: number) => ({
    songKey,
    displayName: songKey,
    viewsGained,
  });
  const current = (...entries: ReturnType<typeof entry>[]) =>
    currentRisingSongs(entries, canonical);

  // The gains come from the tags at the nightly run. Tags can change before the
  // next one, so today's tags can't show that a gain covers the whole song.
  it('leaves out a song with several stored rows, in either order', () => {
    const rows = [entry('phony', 100), entry('x', 70), entry('フォニイ', 50)];
    expect(current(...rows)).toEqual([entry('x', 70)]);
    expect(current(...rows.reverse())).toEqual([entry('x', 70)]);
  });

  it('leaves out a single old row too: the other row may not have been stored', () => {
    expect(current(entry('phony', 100), entry('x', 70))).toEqual([entry('x', 70)]);
  });

  it('keeps rows with current keys as they are', () => {
    const rows = [entry('フォニイ', 9), entry('x', 8), entry('フォニイ!', 7)];
    expect(current(...rows)).toEqual(rows);
  });
});

describe('what counts as a song', () => {
  it('leaves out a spelling whose official name is stoplisted', () => {
    const videos = [video('v1', 'a', 1, '料理'), video('v2', 'b', 2, '料理')];
    const stop = new Set([...STOP, 'cooking']);
    expect(countsOf(videos, stop)).toEqual([]);
    expect(primarySongKeyOf(videos[0], stop, canonical)).toBeNull();
    expect(collectSongHub(videos, stop, 'cooking', canonical)).toBeNull();
    expect(buildStageSongs(groupsOf(videos, stop), stop, 4, canonical)).toEqual([]);
  });

  it('merges a known spelling with extra spaces, under its tag and its URL', () => {
    // Ingestion stores the tag as written, so it can reach the pages.
    const videos = [video('v1', 'a', 1, 'Odo Rupu'), video('v2', 'b', 2, 'オドループ')];
    expect(countsOf(videos)).toEqual([['オドループ', 2]]);
    expect(canonical('odo-rupu')).toBe('オドループ');
    expect(collectSongHub(videos, STOP, 'オドループ', canonical)?.covers).toEqual(videos);
    expect(countsOf([video('v', 'a', 1, '強風 オールバック')])).toEqual([['強風オールバック', 1]]);
  });

  it('keeps other songs apart, however close they are', () => {
    for (const tag of ['Odorupu 2', 'Idol Showdown', 'Phony Song', 'K-POP Song']) {
      expect(canonical(songKeyFromTag(tag))).toBe(songKeyFromTag(tag));
    }
  });

  it('never gives two groups of spellings the same key, with or without hyphens', () => {
    const owners = new Map<string, string>();
    for (const { canonical: name, aliases } of SYNONYM_GROUPS) {
      for (const spelling of [name, ...aliases]) {
        const key = songKeyFromTag(spelling);
        for (const form of [key, key.replaceAll('-', '')]) {
          expect(owners.get(form) ?? name, form).toBe(name);
          owners.set(form, name);
        }
        expect(canonical(spelling), spelling).toBe(name);
        expect(canonical(key), key).toBe(name);
      }
    }
  });

  it('finds a passed-down song that only ranks once its spellings are combined', () => {
    const times = (n: number, song: string) =>
      Array.from({ length: n }, (_, i) => video(`${song}${i}`, 'a', 1, song));
    const others = ['p', 'q', 'r', 's', 't'].flatMap((song) => times(3, song));
    const videos = [...others, ...times(2, 'Phony'), ...times(2, 'フォニイ')];
    expect(passedDown(videos).map((row) => [row.songKey, row.videoCount])).toEqual([
      [KEY, 4],
      ['p', 3],
      ['q', 3],
      ['r', 3],
      ['s', 3],
    ]);
  });

  it('picks passed-down candidates by videos, then people, then key', () => {
    // 13 songs with two videos. Only "a" has one person, so it isn't a candidate.
    const videos = [...'abcdefghijklm'].flatMap((song) => [
      video(`${song}1`, 'x', 1, song),
      video(`${song}2`, song === 'a' ? 'x' : 'y', 2, song),
    ]);
    expect(passedDown(videos).map((row) => row.songKey)).toEqual(['b', 'c', 'd', 'e', 'f']);
    // With "n", 13 songs have two people, so the key decides which 12 are candidates,
    // whatever order the videos come in.
    const tied = [...videos, video('n1', 'x', 1, 'n'), video('n2', 'y', 2, 'n')];
    for (const list of [tied, [...tied].reverse()]) {
      const candidates = passedDownSongs(groupsOf(list), STOP, canonical);
      expect(candidates.map((song) => song.songKey)).toEqual([...'bcdefghijklm']);
    }
    // Among the candidates, people don't decide the order: "n" has the most.
    videos.push({ ...video('n1', 'z', 3, 'n'), participantIds: ['z', 'p', 'q'] });
    videos.push(video('n2', 'z', 4, 'n'));
    expect(passedDown(videos).map((row) => row.songKey)).toEqual(['b', 'c', 'd', 'e', 'f']);
  });
});
