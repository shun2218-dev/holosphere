import { describe, expect, it } from 'vitest';

import en from './dictionaries/en.json';
import ja from './dictionaries/ja.json';
import { findJoinedSentences, joinSentences, sentenceGap } from './sentences';

/** Every string in a dictionary. */
const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : value && typeof value === 'object'
      ? Object.values(value).flatMap(strings)
      : [];

describe('joinSentences', () => {
  it('puts a space between English sentences (#431)', () => {
    expect(
      joinSentences(
        'en',
        'Who was on a stream is read from its title and description, so it can be wrong.',
        'Videos imported up to December 4, 2026.',
      ),
    ).toBe(
      'Who was on a stream is read from its title and description, so it can be wrong. Videos imported up to December 4, 2026.',
    );
  });

  it('puts nothing between Japanese sentences', () => {
    expect(joinSentences('ja', '推定です。', '12月4日までの動画です。')).toBe(
      '推定です。12月4日までの動画です。',
    );
  });

  it('leaves out empty parts', () => {
    expect(joinSentences('en', 'One.', null, false, undefined, '', 'Two.')).toBe('One. Two.');
    expect(joinSentences('en', 'Only.', null)).toBe('Only.');
  });

  it('is a space only in English', () => {
    expect(sentenceGap('en')).toBe(' ');
    expect(sentenceGap('ja')).toBe('');
  });
});

describe('findJoinedSentences', () => {
  it('finds a sentence that runs into the next', () => {
    expect(findJoinedSentences('so it can be wrong.Videos imported')).toEqual(['ng.Vi']);
    expect(findJoinedSentences('Counted.” Then?Next one')).toEqual(['en?Ne']);
  });

  it('lets correctly spaced text, numbers and names through', () => {
    expect(findJoinedSentences('so it can be wrong. Videos imported')).toEqual([]);
    expect(findJoinedSentences('6.2M views, ver.2, holoX, e.g. this, U.S.A.')).toEqual([]);
    expect(findJoinedSentences('推定です。12月4日までの動画です。')).toEqual([]);
  });
});

describe('the English dictionary', () => {
  it('has no sentence running into the next inside one string', () => {
    expect(strings(en).flatMap(findJoinedSentences)).toEqual([]);
  });
});

describe('the Japanese dictionary', () => {
  it('has no string that starts with a space before a word', () => {
    // English strings that follow another sentence may start with a space
    // (" Hosts who aren't…"); the Japanese ones must not, or 「。」 gets a gap.
    expect(strings(ja).filter((s) => /^ \p{L}/u.test(s))).toEqual([]);
  });
});
