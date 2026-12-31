import { describe, expect, it } from 'vitest';

import en from './dictionaries/en.json';
import ja from './dictionaries/ja.json';
import { findJoinedSentences, joinSentences, sentenceGap, storyJoinedSentences } from './sentences';

/** Every string in a dictionary, with its key: `lives.detail.header`. */
const entries = (value: unknown, key = ''): [string, string][] =>
  typeof value === 'string'
    ? [[key, value]]
    : value && typeof value === 'object'
      ? Object.entries(value).flatMap(([k, v]) => entries(v, key ? `${key}.${k}` : k))
      : [];

/**
 * Words and marks the Japanese site doesn't use, and what it says instead: the house
 * style in `docs/UI_SPEC.md` §1.5 (#531). `except` lists the keys that may have them.
 */
const NOT_OUR_WORDS: { find: RegExp; say: string; except?: readonly string[] }[] = [
  { find: /支部/, say: 'ブランチ' },
  { find: /ショート/, say: 'Shorts' },
  { find: /フィルタ/, say: '絞り込み' },
  { find: /絞り込みを?解除/, say: '絞り込みを外す' },
  { find: /歌枠ライブ/, say: '歌枠' },
  { find: /最も/, say: 'いちばん' },
  { find: /ロスター/, say: 'タレント, タレント一覧' },
  // Not 「YouTubeチャンネル」, one word, nor 「HoloSphere、」.
  {
    find: /(?:HoloSphere|Shorts|YouTube|hololive)[でをはがもとにのへや]|[とや](?:HoloSphere|Shorts|YouTube|hololive)/,
    say: 'a space between an English word and a particle',
  },
  { find: /グルーピング/, say: 'まとめる' },
  { find: /ジョブ/, say: '集計' },
  // The section's name (#655). 「オリジナル楽曲」 is a tag in the data, not our text.
  { find: /楽曲/, say: '歌' },
  { find: /お祝い/, say: '誕生日・記念日, 次の記念日' },
  // As a whole heading only: both are fine in a sentence.
  { find: /^これから$/, say: '開催予定' },
  { find: /^これまで$/, say: '開催済み' },
  // A dash is for page titles: 「{name} — 歌」.
  { find: / — /, say: '。', except: ['meta.rootTitle', 'meta.talentMusicTitle'] },
  { find: /マイルストーン/, say: '大台' },
  { find: /わか[るらりっ]/, say: '分かる, 分からない' },
  { find: /回視聴/, say: '回再生' },
  // Counts of streams have the uploads in them too (#555).
  { find: /配信数|[\d}\]]本の配信|配信の(?:本)?数/, say: '配信・動画の数, 配信・動画{count}本' },
  // After a number only: 「曲名」 and 「名前」 are fine.
  { find: /[\d}\]]\s*名/, say: '人' },
  { find: /いま、/, say: '現在、' },
  { find: /％/, say: '%' },
  // The formula, beside 「÷」.
  { find: /＋/, say: '+', except: ['engagementByTag.sub'] },
  { find: /～/, say: '〜 (U+301C)' },
  { find: /[\p{sc=Hira}\p{sc=Kana}\p{sc=Han}ー]\s*:/u, say: '：' },
  { find: /\s：|：\s/, say: '： with no space beside it' },
  // `\s` has the no-break and full-width spaces too.
  { find: /[\d}\]]\s+(?:本|回|人|曲)/, say: 'no space before the unit' },
];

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
    expect(findJoinedSentences('so it can be wrong.Videos imported')).toEqual(['wrong.V']);
    expect(findJoinedSentences('Counted.” Then?Next one')).toEqual(['Then?N']);
  });

  it.each([
    ['a digit', 'Counted on December 4, 2026.See everyone', '2026.S'],
    ['a percent sign', 'A ring marks 0%.Years with fewer', '0%.Y'],
    ['a bracket', 'The total (estimated).Next comes', '(estimated).N'],
    ['a capital letter', 'ReGLOSS is part of JP.Each picture', 'JP.E'],
    ['a closing quote', 'It said “done.”Then it stopped', 'done.”T'],
  ])('finds one after %s (#431)', (_, text, joined) => {
    expect(findJoinedSentences(text)).toEqual([joined]);
  });

  it.each([
    ['a one-letter word', 'so it can be wrong.A stream counts', 'wrong.A'],
    ['"I"', 'It can be wrong.I think so', 'wrong.I'],
    ['a number', 'so it can be wrong.12 videos are left out', 'wrong.12'],
    ['a number with a thousands separator', 'so it can be wrong.1,101 streams', 'wrong.1,101'],
    ['an all-caps branch', 'so it can be wrong.JP Gen 0 is first', 'wrong.J'],
    ['an all-caps unit', 'so it can be wrong.EN Justice debuted', 'wrong.E'],
    ['an all-caps name', 'so it can be wrong.FLOW GLOW is part of JP', 'wrong.F'],
    ['a branch after a branch', 'ReGLOSS is part of JP.ID Gen 3 is not', 'JP.I'],
  ])('finds one when the next sentence starts with %s (#431)', (_, text, joined) => {
    expect(findJoinedSentences(text)).toEqual([joined]);
  });

  it('lets correctly spaced text through', () => {
    expect(findJoinedSentences('so it can be wrong. Videos imported')).toEqual([]);
    expect(findJoinedSentences('A ring marks 0%. Years with fewer')).toEqual([]);
    expect(findJoinedSentences('推定です。12月4日までの動画です。')).toEqual([]);
  });

  it.each([
    ['decimals', '6.2M views, 1.5 hours, 3.14 times'],
    ['version numbers', 'ver.2, ver.2 Remix, v1.2 beta, 1.2.3, Vol.3 Out'],
    ['"e.g." and "U.S.A."', 'e.g. this one, made in the U.S.A. last year'],
    ['lowercase URLs', 'see https://holosphere-eta.vercel.app/en/talents.json or youtube.com'],
    ['domain names in any case', 'on www.YouTube.com and HoloSphere.app/En'],
    ['initials before a name', 'the U.S.A. and the U.K. Next time'],
    [
      '"feat.", "ft." and "vs." before a name',
      'Song feat.Suisei, ft.Mumei, Pekora vs.Miko, Feat.Ina',
    ],
    ['names with dots in them', 'holoX, La+ Darknesss'],
  ])('lets %s through', (_, text) => {
    expect(findJoinedSentences(text)).toEqual([]);
  });

  it.each([
    ['wrong.Me too', 'wrong.M'],
    ['wrong.Co-streams count', 'wrong.C'],
    ['wrong.Info is here', 'wrong.I'],
    ['wrong.App users', 'wrong.A'],
    ['wrong.Jp fans', 'wrong.J'],
  ])('finds "%s": a capitalised top-level domain starts a sentence', (text, joined) => {
    expect(findJoinedSentences(text)).toEqual([joined]);
  });
});

describe('storyJoinedSentences', () => {
  const text = 'It can be wrong.Videos imported. 【歌枠】New.Song title';

  it('fails on every run-together sentence by default', () => {
    expect(storyJoinedSentences(text, undefined)).toEqual(['wrong.V', 'New.S']);
    expect(storyJoinedSentences(text, {})).toEqual(['wrong.V', 'New.S']);
  });

  it('can be turned off for one story', () => {
    expect(storyJoinedSentences(text, false)).toEqual([]);
  });

  it('lets a story allow the joins that are right, such as a posted title', () => {
    expect(storyJoinedSentences(text, { allow: ['New.S'] })).toEqual(['wrong.V']);
  });

  it('allows whole joins only, as the failure prints them', () => {
    expect(storyJoinedSentences(text, { allow: ['New.Song'] })).toEqual(['wrong.V', 'New.S']);
    expect(storyJoinedSentences(text, { allow: ['New'] })).toEqual(['wrong.V', 'New.S']);
  });

  it('ignores an empty allowed join', () => {
    expect(storyJoinedSentences(text, { allow: [''] })).toEqual(['wrong.V', 'New.S']);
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

  it.each(NOT_OUR_WORDS)('never says $find, but $say (#531)', ({ find, except = [] }) => {
    const found = entries(ja).filter(([, text]) => find.test(text));
    expect(found.filter(([key]) => !except.includes(key))).toEqual([]);
    // An exception that is no longer needed goes.
    expect(found.map(([key]) => key)).toEqual(expect.arrayContaining([...except]));
  });
});
