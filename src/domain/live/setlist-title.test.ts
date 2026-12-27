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

  it.each([
    ['失礼しますが、RIP♡、オーバード', ['失礼しますが、RIP♡', 'オーバード']],
    ['ソワレ、天球、彗星は夜を跨いで', ['ソワレ', '天球、彗星は夜を跨いで']],
    ['のんびりと、、ソワレ', ['のんびりと、', 'ソワレ']],
    // Only the start of one is a song of its own.
    ['天球、ソワレ', ['天球', 'ソワレ']],
  ])('keeps a name with a 「、」 whole in %s', (names, songs) => {
    expect(medleyOf(`メドレー（${names}）`)?.songs).toEqual(songs);
  });

  const titles = Object.values(LIVE_SETLISTS).flatMap((setlist) =>
    setlist && setlist.status !== 'none'
      ? setlist.shows.flatMap(({ songs, encore = [] }) =>
          [...songs, ...encore].map(({ title }) => title),
        )
      : [],
  );
  const medleys = [...new Set(titles.filter((title) => /メドレー|medley/i.test(title)))];

  it('never names a piece of a song in the setlists that has a 「、」', () => {
    const whole = [
      ...new Set(
        titles.filter(
          // Two songs at once: neither a song's name nor a medley.
          (title) => title.includes(MEDLEY_JOIN) && !/メドレー|マッシュアップ/.test(title),
        ),
      ),
    ];
    expect(whole).toContain('失礼しますが、RIP♡');
    const pieces = new Set(whole.flatMap((title) => title.split(MEDLEY_JOIN)));
    const named = medleys.flatMap((title) => medleyOf(title)?.songs ?? []);
    expect(named.filter((song) => pieces.has(song))).toEqual([]);
    // Nor would the next medley with any of them: each is known.
    for (const title of whole) {
      expect(medleyOf(`メドレー（A、${title}、B）`)?.songs).toEqual(['A', title, 'B']);
    }
  });

  it('reads every medley in the setlists that names its songs', () => {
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
