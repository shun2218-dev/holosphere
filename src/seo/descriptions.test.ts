import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { talentMusicDescription } from './descriptions';

describe('talentMusicDescription', () => {
  it('says there is nothing yet when there are no covers or originals', () => {
    expect(talentMusicDescription(en.meta, 'Pekora', { covers: 0, originals: 0 }, 'en')).toBe(
      "Pekora's music page. No covers or original songs yet.",
    );
    expect(talentMusicDescription(ja.meta, 'ぺこら', { covers: 0, originals: 0 }, 'ja')).toBe(
      'ぺこらの楽曲のページ。歌ってみたとオリジナル曲は、まだありません。',
    );
  });

  it('counts their other music videos when they have no songs, never "nothing yet" alone', () => {
    expect(
      talentMusicDescription(en.meta, 'Pekora', { covers: 0, originals: 0, others: 1 }, 'en'),
    ).toBe(
      "Pekora's music page. No covers or original songs yet, but 1 video among their Shorts, karaoke streams and dance covers.",
    );
    expect(
      talentMusicDescription(ja.meta, 'ぺこら', { covers: 0, originals: 0, others: 12 }, 'ja'),
    ).toBe(
      'ぺこらの楽曲のページ。歌ってみたとオリジナル曲はまだありませんが、Shorts・歌枠・踊ってみたの動画12本があります。',
    );
    // With songs, the others don't change the sentence.
    expect(
      talentMusicDescription(en.meta, 'Pekora', { covers: 2, originals: 0, others: 9 }, 'en'),
    ).toMatch(/^Pekora's 2 covers: /);
  });

  it('uses the singular for one', () => {
    const text = talentMusicDescription(en.meta, 'Pekora', { covers: 1, originals: 1 }, 'en');
    expect(text).toMatch(/^Pekora's 1 cover and 1 original song: /);
  });

  it('counts the rest, with the locale’s digit grouping', () => {
    expect(talentMusicDescription(en.meta, 'Pekora', { covers: 1234, originals: 2 }, 'en')).toMatch(
      /^Pekora's 1,234 covers and 2 original songs: /,
    );
    expect(talentMusicDescription(ja.meta, 'ぺこら', { covers: 12, originals: 3 }, 'ja')).toMatch(
      /^ぺこらの歌ってみた12本とオリジナル曲3本。/,
    );
  });

  it('leaves out a kind they have none of, and never mentions the removed top songs', () => {
    expect(talentMusicDescription(en.meta, 'Pekora', { covers: 3, originals: 0 }, 'en')).toMatch(
      /^Pekora's 3 covers: /,
    );
    expect(talentMusicDescription(ja.meta, 'ぺこら', { covers: 0, originals: 1 }, 'ja')).toMatch(
      /^ぺこらのオリジナル曲1本。/,
    );
    for (const [dict, locale] of [
      [ja, 'ja'],
      [en, 'en'],
    ] as const) {
      const text = talentMusicDescription(dict.meta, 'x', { covers: 2, originals: 2 }, locale);
      expect(text).not.toMatch(/TOP|most-played/);
    }
  });
});
