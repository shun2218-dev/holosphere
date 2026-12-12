import { describe, expect, it } from 'vitest';

import { BRACKET_STOPWORDS } from '@/ingestion/tags';

import { isFormatTag } from './format-tags';
import { MAJOR_GAME_TAGS } from './game-tags';

describe('isFormatTag (#380)', () => {
  it.each([
    '初見',
    '同時視聴',
    '雑談',
    '歌枠',
    '耐久',
    '縦型',
    '告知',
    'コラボ',
    '初見歓迎',
    // The fixture dataset's format tags (src/data/hololive.ts).
    'collab',
    'karaoke',
    'endurance',
    'morning',
    'event',
  ])('leaves out the format tag %s', (tag) => {
    expect(isFormatTag(tag)).toBe(true);
  });

  it('matches regardless of width, case and spaces', () => {
    expect(isFormatTag('初見 プレイ')).toBe(true);
    expect(isFormatTag('ＣＯＬＬＡＢ')).toBe(true);
    expect(isFormatTag('Watch Along')).toBe(true);
  });

  it('treats hyphens, underscores, dots and 「・」 between words like spaces', () => {
    for (const tag of [
      'watch party',
      'watchparty',
      'watch-party',
      'watch_party',
      'Watch-Along',
      'watch.along',
      'members-only',
      'Members Only',
      'members_only',
      '同時・視聴',
      'free-talk',
    ]) {
      expect(isFormatTag(tag)).toBe(true);
    }
  });

  it('keeps everything in the ingestion stoplist out too', () => {
    for (const word of BRACKET_STOPWORDS) expect(isFormatTag(word)).toBe(true);
  });

  it('matches whole tags only, so a name that contains a format word stays', () => {
    expect(isFormatTag('初見殺し')).toBe(false);
    expect(isFormatTag('雑談配信のゲーム')).toBe(false);
  });

  it.each([
    'Minecraft',
    'Apex Legends',
    'テトリス99',
    'retro',
    'horror',
    'building',
    'sports-festival',
  ])('keeps the game or topic %s', (tag) => {
    expect(isFormatTag(tag)).toBe(false);
  });

  it('never drops a major game', () => {
    for (const game of MAJOR_GAME_TAGS) expect(isFormatTag(game)).toBe(false);
  });
});
