/**
 * Every count, list and link must agree with the song page about a song with
 * several spellings (#308). Uses the real alias seed, as the pages do.
 */
import { describe, expect, it } from 'vitest';

import { canonicalTagForSongKey as canonical } from '@/ingestion/tags';
import { buildMusicRankings, groupMusicSongs } from '@/scripts/_music';

import { buildSongTagStoplist, type MusicVideo } from '../video/music';
import { coverCountsBySongKey, primarySongKeyOf } from './cover-counts';
import { collectSongHub } from './song-hub';
import { songKeyFromTag } from './song-key';
import { pioneerOf } from './song-lineage';
import { buildPassedDownRows, passedDownSongs } from './song-ranking';
import { searchSongKeys, videosOfSongs } from './song-search';
import { buildStageSongs } from './song-stage';
import { hasOldSongKeys, mergeRisingSongs, mergeStoredSongs } from './stored-songs';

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
    const songs = buildStageSongs(videos, STOP, 4, canonical);
    expect(songs).toHaveLength(1);
    expect(songs[0]).toMatchObject({
      songKey: KEY,
      displayName: 'フォニイ',
      videoCount: 3,
      talentCount: 2,
    });
  });

  it('video cards', () => {
    expect([...coverCountsBySongKey(videos, STOP, canonical)]).toEqual([[KEY, 3]]);
    for (const v of videos) expect(primarySongKeyOf(v, STOP, canonical)).toBe(KEY);
  });

  it('search, by either spelling or part of one a video uses', () => {
    const counts = coverCountsBySongKey(videos, STOP, canonical);
    const spellings = [...coverCountsBySongKey(videos, STOP, (key) => key).keys()];
    const options = { limit: 5, canonicalKey: canonical, spellings };
    for (const q of ['フォニイ', 'Phony', 'phon']) {
      expect(searchSongKeys(q, counts, options)).toEqual([KEY]);
    }
    expect(videosOfSongs(videos, STOP, [KEY], canonical)).toEqual(videos);
  });

  it('passed down', () => {
    const counts = coverCountsBySongKey(videos, STOP, canonical);
    expect(buildPassedDownRows(passedDownSongs(videos, STOP, counts, canonical))).toEqual([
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
    });
    // What the old job stored: one row per spelling.
    const old = [...coverCountsBySongKey(videos, STOP, (key) => key)].map(([key, n]) =>
      row(key, n),
    );
    const other = row('other', 2);
    expect(hasOldSongKeys([...old, other], canonical)).toBe(true);
    expect(mergeStoredSongs([other, ...old], videos, STOP, canonical)).toEqual([
      { songKey: KEY, displayName: 'フォニイ', videoCount: 3, talentCount: 2 },
      other,
    ]);
  });
});

describe('stored rows', () => {
  it('are left alone when every key is current', () => {
    const rows = [{ songKey: 'b', displayName: 'B', videoCount: 1, talentCount: 1 }];
    expect(hasOldSongKeys(rows, canonical)).toBe(false);
    expect(mergeStoredSongs(rows, [], STOP, canonical)).toEqual(rows);
  });

  it('drop an old key whose song has no videos left, so no link is dead', () => {
    const rows = [{ songKey: 'phony', displayName: 'Phony', videoCount: 1, talentCount: 1 }];
    expect(mergeStoredSongs(rows, [], STOP, canonical)).toEqual([]);
  });

  it('rising: shows a song once, keeping the larger gain instead of adding them', () => {
    const entry = (songKey: string, viewsGained: number) => ({
      songKey,
      displayName: songKey,
      viewsGained,
    });
    expect(
      mergeRisingSongs(
        [entry('phony', 9), entry('x', 8), entry('フォニイ', 7), entry('料理', 5)],
        new Set(['cooking']),
        canonical,
      ),
    ).toEqual([{ songKey: KEY, displayName: 'フォニイ', viewsGained: 9 }, entry('x', 8)]);
  });
});

describe('what counts as a song', () => {
  it('leaves out a spelling whose official name is stoplisted', () => {
    const videos = [video('v1', 'a', 1, '料理'), video('v2', 'b', 2, '料理')];
    const stop = new Set([...STOP, 'cooking']);
    expect(coverCountsBySongKey(videos, stop, canonical).size).toBe(0);
    expect(primarySongKeyOf(videos[0], stop, canonical)).toBeNull();
    expect(collectSongHub(videos, stop, 'cooking', canonical)).toBeNull();
    expect(buildStageSongs(videos, stop, 4, canonical)).toEqual([]);
  });

  it('gives a tag the key its own URL resolves to, even with unusual spacing', () => {
    const spaced = video('v1', 'a', 1, 'Odo Rupu');
    const key = primarySongKeyOf(spaced, STOP, canonical) ?? '';
    const fromUrl = songKeyFromTag(canonical(key));
    expect(collectSongHub([spaced], STOP, fromUrl, canonical)?.covers).toEqual([spaced]);
  });

  it('finds a passed-down song that only ranks once its spellings are combined', () => {
    const times = (n: number, song: string) =>
      Array.from({ length: n }, (_, i) => video(`${song}${i}`, 'a', 1, song));
    const others = ['p', 'q', 'r', 's', 't'].flatMap((song) => times(3, song));
    const videos = [...others, ...times(2, 'Phony'), ...times(2, 'フォニイ')];
    const counts = coverCountsBySongKey(videos, STOP, canonical);
    const rows = buildPassedDownRows(passedDownSongs(videos, STOP, counts, canonical));
    expect(rows.map((row) => [row.songKey, row.videoCount])).toEqual([
      [KEY, 4],
      ['p', 3],
      ['q', 3],
      ['r', 3],
      ['s', 3],
    ]);
  });
});
