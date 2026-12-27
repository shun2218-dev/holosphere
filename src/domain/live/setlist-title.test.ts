import { describe, expect, it } from 'vitest';

import { LIVE_SETLISTS } from '@/data/live-setlists';
import { canonicalTagForSongKey } from '@/ingestion/tags';

import { MEDLEY_JOIN, medleyOf, songKeyOfTitle } from './setlist-title';

const keyOf = (title: string) => songKeyOfTitle(title, new Set(), canonicalTagForSongKey);

describe('medleyOf', () => {
  it('takes a medley apart into the songs it names', () => {
    expect(medleyOf('hololiveメドレー②（Color Rise Harmony、Ridin’ on Dreams）')).toEqual({
      before: 'hololiveメドレー②（',
      songs: ['Color Rise Harmony', 'Ridin’ on Dreams'],
      after: '）',
    });
    // Half-width brackets belong to the song.
    expect(medleyOf('星街すいせいメドレー（灼熱にて純情(wii-wii-woo)、ソワレ）')?.songs).toEqual([
      '灼熱にて純情(wii-wii-woo)',
      'ソワレ',
    ]);
  });

  it.each([
    'holoX踊らにゃ損々サービスメドレー',
    'Myth Medley',
    '夢色アスタリスク（Dreaming! ver.）',
    '天球、彗星は夜を跨いで',
  ])('leaves %s whole', (title) => {
    expect(medleyOf(title)).toBeNull();
  });

  it('reads every medley in the setlists that names its songs', () => {
    const titles = Object.values(LIVE_SETLISTS).flatMap((setlist) =>
      setlist && setlist.status !== 'none'
        ? setlist.shows.flatMap(({ songs, encore = [] }) =>
            [...songs, ...encore].map(({ title }) => title),
          )
        : [],
    );
    const medleys = [...new Set(titles.filter((title) => /メドレー|medley/i.test(title)))];
    expect(medleys.filter((title) => medleyOf(title) === null).toSorted()).toEqual([
      // No source names their songs.
      'Myth Medley',
      'Promise Medley',
      'holoX踊らにゃ損々サービスメドレー',
    ]);
    for (const title of medleys) {
      const medley = medleyOf(title);
      if (!medley) continue;
      expect(medley.before + medley.songs.join(MEDLEY_JOIN) + medley.after).toBe(title);
      expect(medley.songs.filter((song) => song === '' || song !== song.trim())).toEqual([]);
    }
  });
});

describe('songKeyOfTitle', () => {
  it('is the key of the song’s page, whichever spelling it has', () => {
    expect(keyOf('Stellar Stellar')).toBe('stellar-stellar');
    expect(keyOf('フォニィ')).toBe(keyOf('フォニイ'));
  });

  it('is nothing for a key two songs share, or for no name', () => {
    expect(['TwiLight', 'Twilight', 'ERROR', '-ERROR', ' '].map(keyOf)).toEqual(
      Array(5).fill(null),
    );
  });
});
