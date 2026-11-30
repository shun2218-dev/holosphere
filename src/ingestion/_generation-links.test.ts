import { describe, expect, it } from 'vitest';

import {
  type LinkBlockTalent,
  PROMPT_DESCRIPTION_CHARS,
  stripGenerationLinkPhantoms,
} from './_generation-links';

// Every name, handle and description here is invented.
const ROSTER: LinkBlockTalent[] = [
  { id: 'host', name: 'Wendra Hollis', nameJp: 'ウェンドラ・ホリス', generation: 'id_gen3' },
  { id: 'lumi', name: 'Lumira Tesk', nameJp: 'ルミラ・テスク', generation: 'id_gen3' },
  { id: 'quen', name: "Quenby Or'so", nameJp: 'クエンビー・オルソ', generation: 'id_gen3' },
  // Not in the host's generation. The first one's name contains Lumira Tesk's.
  { id: 'lumirina', name: 'Lumira Teskova', generation: 'id_gen2' },
  { id: 'brax', name: 'Braxen Dupree', generation: 'id_gen2' },
  { id: 'jp1', name: 'Kuzuha Petora', nameJp: '葛葉ぺとら', generation: 'gen3' },
  { id: 'jp2', name: 'Mizore Donna', nameJp: '霙野ドンナ', generation: 'gen3' },
  { id: 'jp3', name: 'Saegusa Yuzu', nameJp: 'さえぐさゆず', generation: 'gen3' },
];

const TITLE = '【Stardew Valley】 a quiet morning';
const HEADING = '↓↓↓ Support holoh3ro ↓↓↓';

const entry = (name: string, handle: string): string =>
  [
    `【${name}】`,
    `• Twitter:  https://twitter.com/${handle}`,
    `• Instagram: https://www.instagram.com/${handle}/`,
    `• Tiktok: https://www.tiktok.com/@${handle}`,
    `• Facebook: https://www.facebook.com/${handle}`,
    `• Youtube: https://www.youtube.com/@${handle}`,
  ].join('\n');

const LUMI = entry('Lumira Tesk', 'lumiratesk');
const QUEN = entry("Quenby Or'so", 'holoid_qorb');
const BLOCK = `${LUMI}\n${QUEN}`;
const ALL = ['host', 'lumi', 'quen'];

const strip = (
  description: string | null | undefined,
  title = TITLE,
  participants: readonly string[] = ALL,
) => stripGenerationLinkPhantoms(title, description, 'host', participants, ROSTER);

describe('stripGenerationLinkPhantoms: removes people who are only in a link block', () => {
  it.each([
    ['with a support heading', `Enjoy!\n\n${HEADING}\n${BLOCK}`],
    ['without a heading', `Enjoy!\n\n${BLOCK}`],
    ['with a generation heading', `Enjoy!\n\nHololive Indonesia Gen 3\n${BLOCK}`],
    ['with "members" in a support heading', `Support the Gen 3 members\n${BLOCK}`],
    ['with a space inside the brackets', BLOCK.replaceAll('】', ' 】')],
    ['with Windows line endings', `Enjoy!\n${BLOCK}`.replaceAll('\n', '\r\n')],
    ['with a blank line after each name', BLOCK.replaceAll('】\n', '】\n\n')],
    ['with a blank line between entries', `${LUMI}\n\n\n${QUEN}`],
    ['with other lines after each name', BLOCK.replaceAll('】\n', '】\nA cheerful baker\n~ ~\n')],
    [
      'with the channel name after a name',
      BLOCK.replace('【Lumira Tesk】', '【Lumira Tesk】\nLumira Tesk Ch. hololive-ID'),
    ],
    ['with full-width letters', BLOCK.replace('Lumira Tesk', 'Ｌｕｍｉｒａ　Ｔｅｓｋ')],
    ['with another case', BLOCK.replace('Lumira Tesk', 'LUMIRA TESK')],
    ['with a different apostrophe', BLOCK.replace("Or'so", 'Or’so')],
    ['with a Japanese name without ・', BLOCK.replace('Lumira Tesk', 'ルミラテスク')],
    ['with both names', BLOCK.replace('Lumira Tesk', 'Lumira Tesk / ルミラ・テスク')],
    ['with decoration around a name', BLOCK.replace('【Lumira Tesk】', '✦【Lumira Tesk】✦')],
    ["after the host's own entry", `${entry('Wendra Hollis', 'wendra')}\n${BLOCK}`],
    [
      "after the host's links under a section title",
      `【My Social Media】\n• Twitter: / wendra\n• Instagram: / wendra\n\n${BLOCK}`,
    ],
    ['with unrelated mentions', `Character art by @someartist\nBGM by @tunesmith\n\n${BLOCK}`],
  ])('%s', (_, description) => {
    expect(strip(description)).toEqual(['host']);
  });

  it("accepts YouTube's shortened links", () => {
    const short = (name: string, handle: string) =>
      `【${name}】\n• Twitter:   / ${handle}  \n• Instagram:   / ${handle}  \n• Youtube:   / @${handle}`;
    expect(
      strip(`${short('Lumira Tesk', 'lumiratesk')}\n${short("Quenby Or'so", 'qorb')}`),
    ).toEqual(['host']);
  });

  it('accepts other labels and plain URLs', () => {
    const links = (name: string, handle: string) =>
      `【${name}】\nX: https://x.com/${handle}\nhttps://www.instagram.com/${handle}\nYouTube Channel: https://youtube.com/@${handle}`;
    expect(
      strip(`${links('Lumira Tesk', 'lumiratesk')}\n${links("Quenby Or'so", 'qorb')}`),
    ).toEqual(['host']);
  });

  it('accepts part of the generation only under a support heading', () => {
    const roster: LinkBlockTalent[] = [
      ...ROSTER,
      { id: 'fourth', name: 'Nadiv Ekko', generation: 'id_gen3' },
    ];
    const run = (description: string) =>
      stripGenerationLinkPhantoms(TITLE, description, 'host', ALL, roster);
    expect(run(`${HEADING}\n${BLOCK}`)).toEqual(['host']);
    expect(run(`Hololive Indonesia Gen 3\n${BLOCK}`)).toEqual(ALL);
    expect(run(BLOCK)).toEqual(ALL);
  });

  it("ignores the host's own affiliation at the end of a title", () => {
    expect(strip(BLOCK, `${TITLE} 【Wendra Hollis / hololive ID 3rd Gen】`)).toEqual(['host']);
  });

  it('keeps people from other generations and the order, and never changes the input', () => {
    const input = ['quen', 'brax', 'host', 'lumi'];
    expect(strip(BLOCK, TITLE, input)).toEqual(['brax', 'host']);
    expect(input).toEqual(['quen', 'brax', 'host', 'lumi']);
  });
});

describe('stripGenerationLinkPhantoms: keeps only the person with evidence', () => {
  it.each([
    ['a mention in a sentence', 'fishing at noon, @lumiratesk @someone'],
    ['a line of handles', '@LumiraTesk @EeeFff'],
    ['a handle with only the start of a name', '@xLumiQuack_en'],
    ['a first name', 'Lumira dropped by'],
    ['a full name without spaces', 'LUMIRATESK'],
    ['a name inside a longer word', 'ilovelumira'],
    ['a three-letter nickname', 'Tes is here'],
    ['a Japanese name', 'ルミラが遊びに来ました'],
    ['a Japanese nickname, in hiragana', 'るみちゃん！'],
    ['credits', '📹 Lumira Tesk, Someone Else'],
    ['a bracketed name without links', '【Lumira Tesk】'],
    ['a URL outside the block', 'https://www.youtube.com/@LumiraTesk'],
    ['a line too long to parse', `${'x '.repeat(400)}Lumira`],
  ])('%s', (_, evidence) => {
    expect(strip(`${evidence}\n\n${HEADING}\n${BLOCK}`)).toEqual(['host', 'lumi']);
    expect(strip(`${HEADING}\n${BLOCK}\n\n${evidence}`)).toEqual(['host', 'lumi']);
  });

  it('"with @handle" in a sentence above a support heading', () => {
    expect(strip(`fishing with @lumiratesk @someone\n${HEADING}\n${BLOCK}`)).toEqual([
      'host',
      'lumi',
    ]);
  });

  it('a handle that only the block connects to them', () => {
    expect(strip(`hi @holoid_qorb\n${BLOCK}`)).toEqual(['host', 'quen']);
  });

  it.each([
    ['a name', `${TITLE} Lumira`],
    ['a hashtag', `${TITLE} #lumiratesk`],
    ['a hashtag with the start of a name', `${TITLE} #TeamLumi`],
    ['a Japanese nickname', `${TITLE} るみと`],
  ])('%s in the title', (_, title) => {
    expect(strip(BLOCK, title)).toEqual(['host', 'lumi']);
  });

  it('a guest list with handles, with or without names', () => {
    const others = Array.from({ length: 15 }, (_, i) => `@outsider${i}`).join('\n');
    expect(strip(`🥕ゲスト\n${others}\n@lumiratesk\n\n${HEADING}\n${BLOCK}`)).toEqual([
      'host',
      'lumi',
    ]);
    expect(strip(`【guest】\nLumira Tesk @x\n\n${HEADING}\n${BLOCK}`)).toEqual(['host', 'lumi']);
  });

  it('an entry in a guest section, and another under a support heading', () => {
    expect(strip(`Guest\n${LUMI}\n\n${HEADING}\n${BLOCK}`)).toEqual(['host', 'lumi']);
  });

  it('evidence after the part of the description that Gemini reads', () => {
    const filler = 'zzz\n'.repeat(PROMPT_DESCRIPTION_CHARS / 2);
    expect(strip(`${BLOCK}\n${filler}thank you Lumira`)).toEqual(['host', 'lumi']);
  });

  it.each([
    ['text after a link', '• Twitch: https://twitch.tv/lumiratesk (she joins at 1:00)'],
    ['the same service again', '• Youtube: https://www.youtube.com/@LumiraTesk'],
    ['an unlabelled link after a blank line', '\nhttps://www.twitch.tv/lumiratesk'],
    ['a link to a video', '• Twitch: https://twitch.tv/lumiratesk/video/1'],
  ])('%s at the end of another entry', (_, line) => {
    expect(strip(`${BLOCK}\n${line}`)).toEqual(['host', 'lumi']);
  });
});

describe('stripGenerationLinkPhantoms: Japanese names', () => {
  const block = [
    entry('葛葉ぺとら', 'abcxyz'),
    entry('霙野ドンナ', 'defxyz'),
    entry('さえぐさゆず', 'ghixyz'),
  ].join('\n');
  const run = (text: string, hostId: string, participants: string[]) =>
    stripGenerationLinkPhantoms('散歩', `${text}\n${block}`, hostId, participants, ROSTER);

  it('removes them without evidence', () => {
    expect(run('', 'jp3', ['jp3', 'jp1', 'jp2'])).toEqual(['jp3']);
  });

  it.each(['ぺとちゃん @unknown', 'ペトちゃん', '葛葉さん'])('keeps %s', (text) => {
    expect(run(text, 'jp3', ['jp3', 'jp1', 'jp2'])).toEqual(['jp3', 'jp1']);
  });

  it('checks every pair of letters when the name is in one script', () => {
    expect(run('ゆずちゃん', 'jp1', ['jp1', 'jp2', 'jp3'])).toEqual(['jp1', 'jp3']);
  });
});

describe('stripGenerationLinkPhantoms: keeps everyone when unsure', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['empty', ''],
    ['blank', ' \n '],
    ['without any names', 'Thanks for watching!'],
  ])('a description that is %s', (_, description) => {
    expect(strip(description)).toEqual(ALL);
  });

  it.each([
    'guest',
    '🥕ゲスト',
    '【guest】',
    '出演',
    'Collab members:',
    'members in this stream',
    'with',
    '今日のメンバー',
    "Support today's Gen 3 members",
    'Support our guests from holoh3ro',
  ])('"%s" above the block', (heading) => {
    expect(strip(`${heading}\n${BLOCK}`)).toEqual(ALL);
    expect(strip(`${heading}\n\n${BLOCK}`)).toEqual(ALL);
    expect(strip(`${heading}\nPlease be nice\n${BLOCK}`)).toEqual(ALL);
  });

  it('a guest heading further up, even above a generation heading', () => {
    expect(strip(`Guests\na\nb\nc\nHololive Indonesia Gen 3\n${BLOCK}`)).toEqual(ALL);
    expect(strip(`Guests\nhttps://example.com\na\nb\n${BLOCK}`)).toEqual(ALL);
    expect(strip(`Guests\n${HEADING}\na\nb\n${BLOCK}`)).toEqual(ALL);
  });

  it('a guest heading, then a support line that does not name the generation', () => {
    expect(strip(`Guests\na\nFollow them!\nb\n${BLOCK}`)).toEqual(ALL);
  });

  it('a role between a name and its links, or between entries', () => {
    expect(strip(BLOCK.replace('】\n', '】\nVocals\n'))).toEqual(ALL);
    expect(strip(`${LUMI}\nGuest:\n${QUEN}`)).toEqual(ALL);
  });

  it('too many lines between a name and its links', () => {
    expect(strip(BLOCK.replaceAll('】\n', '】\na\nb\nc\nd\n'))).toEqual(ALL);
  });

  it('only part of the generation, or one person under a support heading', () => {
    expect(strip(LUMI)).toEqual(ALL);
    expect(strip(`${HEADING}\n${LUMI}`)).toEqual(ALL);
  });

  it('someone from another generation, or outside the roster, in the block', () => {
    expect(strip(`${HEADING}\n${BLOCK}\n${entry('Braxen Dupree', 'brax')}`)).toEqual(ALL);
    expect(strip(`${HEADING}\n${BLOCK}\n${entry('Indie Person', 'indie')}`)).toEqual(ALL);
    expect(strip(`${HEADING}\n${entry('Indie Person', 'indie')}\n${BLOCK}`)).toEqual(ALL);
  });

  it('a similar name, or only part of a name, in the brackets', () => {
    expect(strip(BLOCK.replace('Lumira Tesk', 'Lumira Teskova'))).toEqual(ALL);
    expect(strip(BLOCK.replace('Lumira Tesk', 'Lumira'))).toEqual(ALL);
  });

  it('names without brackets', () => {
    expect(strip(BLOCK.replace(/[【】]/g, ''))).toEqual(ALL);
  });

  it('one link per person, as in many guest lists', () => {
    const one = (name: string, handle: string) => `【${name}】\nhttps://youtube.com/@${handle}`;
    expect(strip(`${one('Lumira Tesk', 'lt')}\n${one("Quenby Or'so", 'qo')}`)).toEqual(ALL);
  });

  it('links to videos instead of profiles', () => {
    const pov = (name: string) =>
      `【${name}】\n• Youtube: https://www.youtube.com/watch?v=abc\n• Twitter: / abc`;
    expect(strip(`${pov('Lumira Tesk')}\n${pov("Quenby Or'so")}`)).toEqual(ALL);
  });

  it('a block that starts or continues after the part that Gemini reads', () => {
    const upTo = (length: number) => `${'z'.repeat(length - 1)}\n`;
    expect(strip(`${upTo(PROMPT_DESCRIPTION_CHARS)}${BLOCK}`)).toEqual(ALL);
    expect(strip(`${upTo(PROMPT_DESCRIPTION_CHARS - LUMI.length)}${BLOCK}`)).toEqual(ALL);
    expect(strip(`${upTo(PROMPT_DESCRIPTION_CHARS - BLOCK.length)}${BLOCK}`)).toEqual(['host']);
  });

  it.each([
    'Minecraft holoh3ro',
    'ホロライブ3期生で遊ぶ',
    'ひとりで雑談 /ホロライブ４期生',
    'Gen 3 plays Overcooked',
    'Overcooked COLLAB',
    'オフコラボ',
    'Overcooked with friends',
    'A × B',
    '3rd Anniversary',
    'holoh3ro games 【Wendra Hollis / hololive ID 3rd Gen】',
    'Gen 3 games 【Wendra Hollis / hololive ID 3rd Gen】',
  ])('the title "%s"', (title) => {
    expect(strip(BLOCK, title)).toEqual(ALL);
  });

  it('the group and a collab word on the same line outside the block', () => {
    expect(strip(`Playing with holoh3ro!\n\nEnjoy\nthe\nshow\n${BLOCK}`)).toEqual(ALL);
    expect(strip(`I am from holoh3ro.\n${BLOCK}`)).toEqual(['host']);
  });

  it('a roster without the host, or without generations', () => {
    const run = (roster: LinkBlockTalent[]) =>
      stripGenerationLinkPhantoms(TITLE, BLOCK, 'host', ALL, roster);
    expect(run(ROSTER.filter(({ id }) => id !== 'host'))).toEqual(ALL);
    expect(run(ROSTER.map(({ id, name }) => ({ id, name })))).toEqual(ALL);
  });

  it('a name that two people share', () => {
    const twin = { ...ROSTER[1], id: 'twin', generation: 'gen0' as const };
    for (const roster of [
      [...ROSTER, twin],
      [twin, ...ROSTER],
    ]) {
      expect(stripGenerationLinkPhantoms(TITLE, BLOCK, 'host', ALL, roster)).toEqual(ALL);
    }
  });
});

describe('stripGenerationLinkPhantoms: long input', () => {
  // Quadratic work on any of these would take far longer than the limit.
  it.each([
    ['one long line', '【'.repeat(300_000)],
    ['long runs of symbols', '• '.repeat(150_000)],
    ['many blank lines', '\n'.repeat(300_000)],
    ['many headings', '【Lumira Tesk】\n'.repeat(20_000)],
    ['many headings, each with blank lines', `【Lumira Tesk】${'\n'.repeat(50)}`.repeat(5_000)],
    ['many mentions', '@'.repeat(300_000)],
    ['many spaces in a link', `• Twitter:${' '.repeat(300_000)}x y`],
  ])('%s', (_, filler) => {
    const start = performance.now();
    expect(strip(`${BLOCK}\n${filler}`)).toContain('host');
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
