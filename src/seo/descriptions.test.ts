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

  it('uses the singular for one', () => {
    const text = talentMusicDescription(en.meta, 'Pekora', { covers: 1, originals: 1 }, 'en');
    expect(text).toMatch(/^Pekora's 1 cover and 1 original song: /);
  });

  it('counts the rest, with the locale’s digit grouping', () => {
    expect(talentMusicDescription(en.meta, 'Pekora', { covers: 1234, originals: 0 }, 'en')).toMatch(
      /^Pekora's 1,234 covers and 0 original songs: /,
    );
    expect(talentMusicDescription(ja.meta, 'ぺこら', { covers: 12, originals: 3 }, 'ja')).toMatch(
      /^ぺこらの歌ってみた12本とオリジナル曲3本。/,
    );
  });
});
