import { describe, expect, it } from 'vitest';

import { ENDED_ACTIVITIES } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';

import {
  AFTER_GRADUATION,
  ALL_NICKNAMES,
  descriptionCollabWord,
  foldText,
  isAfterGraduation,
  isOwnHandle,
  lineHintsAtCollab,
  mentions,
  NICKNAMES,
  titleHintsAtCollab,
} from './_phantom-mate-names';
import {
  answerNames,
  applyVetoes,
  type ComparedVideo,
  compareWithNow,
  type Decision,
  decideFromList,
  descriptionSign,
  isSoundAnswer,
  linkedVideoIds,
  listReport,
  type MateRecord,
  matesOn,
  newRecord,
  ownerList,
  parseMateRecord,
  parseVetoes,
  parseVideoList,
  pickExamples,
  planMateRepairs,
  REASONS,
  type RosterTalent,
  RULES_VERSION,
  type SavedStream,
  titleSign,
} from './_repair-phantom-mates';

// Every description here is invented. Never put a real one in this repository.

const ROSTER: RosterTalent[] = TALENTS.map(
  ({ id, name, nameJp, generation, youtubeChannelId }) => ({
    id,
    name,
    nameJp: nameJp ?? null,
    generation,
    channelId: youtubeChannelId ?? null,
  }),
);
const person = (id: string): RosterTalent => {
  const found = ROSTER.find((talent) => talent.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const KOBO = 'kobo-kanaeru';
const ZETA = 'vestia-zeta';
const KAELA = 'kaela-kovalskia';
const SANA = 'tsukumo-sana';
const KRONII = 'ouro-kronii';

const PROFILES = [
  '【Vestia Zeta】',
  'Twitter: https://twitter.com/vestiazeta',
  'Instagram: https://www.instagram.com/vestiazeta/',
  '【Kaela Kovalskia】',
  'Twitter: https://twitter.com/kaelakovalskia',
  'Instagram: https://www.instagram.com/kaelakovalskia/',
];
const FOOTER = [
  'Be kind in chat and have fun.',
  '',
  '↓↓↓ Support holoh3ro ↓↓↓',
  ...PROFILES,
  '',
  'Thanks for reading!',
];

const day = (n: number) => new Date(Date.UTC(2023, 0, 1 + n)).toISOString();
const video = (id: string, lines: string[], n = 0): ComparedVideo => ({
  id,
  description: lines.join('\n'),
  startedAt: day(n),
});
/** The host's other videos, a few days apart, each with its own first line. */
const others = (count = 8, footer = FOOTER, step = 5): ComparedVideo[] =>
  Array.from({ length: count }, (_, i) =>
    video(`other${i}`, [`Building part ${i} of my house`, '', ...footer], (i + 1) * step),
  );
const weekly = (count: number, block: (i: number) => string[]): ComparedVideo[] =>
  Array.from({ length: count }, (_, i) => video(`w${i}`, [`Week ${i}`, ...block(i)], (i + 1) * 7));
const sign = (lines: string[], mateId: string, compared = others(), hostId = KOBO): string | null =>
  descriptionSign(video('target', lines), person(mateId), hostId, ROSTER, compared).reason;

describe('names', () => {
  it('covers the generations of the plan, and knows everyone in it', () => {
    const planned = ['en_promise', 'id_gen1', 'id_gen2', 'id_gen3'];
    for (const { id, generation } of ROSTER) {
      if (planned.includes(generation)) expect(NICKNAMES[id], id).toBeDefined();
    }
    for (const id of Object.keys(NICKNAMES)) expect(person(id).id).toBe(id);
  });

  it.each([
    ['青くんとあそぶ', 'hiodoshi-ao'],
    ['FUWAMOCO visits the archive!', 'mococo-abyssgard'],
    ['Mococo visits the archive!', 'mococo-abyssgard'],
    ['もここと散歩', 'mococo-abyssgard'],
    ['𝗦𝗮𝗻𝗮 is here', SANA],
    ['#SanaArt #KroniiArt', SANA],
    ['withSana', SANA],
    ['https://twitter.com/tsukumosana', SANA],
    ['T s u k u m o S a n a', SANA],
    ['九十九佐命', SANA],
    ['IRyS', 'irys'],
    ['ベーちゃんと', 'hakos-baelz'],
    ['🪐', SANA],
    ['https://www.youtube.com/channel/UCsUj0dszADCGbF3gNrQEuSQ', SANA],
  ])('finds the person in %s', (text, id) => {
    expect(mentions(text, person(id))).toBe(true);
  });

  it('finds every full name, part between dots and nickname in any script or case', () => {
    // What the names were before they were also cut where the script changes. A stricter
    // rule for those new parts must never apply to these.
    for (const talent of ROSTER) {
      const { id, name, nameJp } = talent;
      const known = [
        name,
        nameJp ?? '',
        ...(nameJp ?? '').split(/[・･]/),
        ...(ALL_NICKNAMES[id] ?? []),
      ];
      for (const text of known.filter((part) => part !== '')) {
        for (const spelling of [
          text,
          foldText(text),
          text.toUpperCase(),
          `「${foldText(text)}」と`,
        ]) {
          expect(mentions(spelling, talent), `${id}: ${spelling}`).toBe(true);
        }
      }
    }
    expect(mentions('あきとマイクラ', person('aki-rosenthal'))).toBe(true);
    expect(mentions('ここからマイクラ', person('kiryu-coco'))).toBe(false);
  });

  it('does not find short names inside other words', () => {
    expect(mentions('hanya banyak bertanya', person('anya-melfissa'))).toBe(false);
    expect(mentions('this has an audio problem, nice asana', person(SANA))).toBe(false);
    expect(mentions('a separate strategy', person('hakos-baelz'))).toBe(false);
  });

  it('tells adventure from Advent', () => {
    expect(titleHintsAtCollab('A big adventure')).toBe(false);
    expect(titleHintsAtCollab('holoAdvent game night')).toBe(true);
    expect(titleHintsAtCollab('Advent!')).toBe(true);
  });

  it('folds kana and styles, and keeps the text before splitting it', () => {
    expect(foldText('ＩＲｙＳ')).toContain('irys');
    expect(foldText('コラボ')).toBe('こらぼ');
  });
});

describe('titleSign', () => {
  const of = (title: string, mate = KAELA, hostId = KOBO, startedAt = day(0)) =>
    titleSign({ title, startedAt, hostId }, person(mate), ROSTER).reason;

  it.each([
    ['【SKYRIM】Exploring the new world', null],
    ['【SKYRIM】Exploring【Kobo Kanaeru】', null],
    ['Kobo Kanaeru & hololive ID 3rd Gen', 'title-collab-word'],
    ['Mabar bareng holoH3ro', 'title-collab-word'],
    ['Skyrim w/ friends', 'title-collab-word'],
    ['【コラボ】スカイリム', 'title-collab-word'],
    ['同期とスカイリム', 'title-collab-word'],
    ['Kobo × ???', 'title-collab-word'],
    ['My 3D birthday', 'title-collab-word'],
    ['Kaela teaches me to mine', 'title-names-them'],
    ['Zeta teaches me to mine', 'title-names-other'],
    ['Cooking for Usada Pekora', 'title-names-other'],
    ['Skyrim: Biboo', 'title-names-other'],
    ['Skyrim | Matsuri', 'title-names-other'],
    ['まつりとスカイリム', 'title-names-other'],
    ['ココとスカイリム', 'title-names-other'],
    ['ここからスカイリム', null],
    ['ロボットさん', null],
    ['Peko peko', 'title-names-other'],
    ['Skyrim デュエット', 'title-collab-word'],
    ['Evening Duet', 'title-collab-word'],
    ['2人でスカイリム', 'title-collab-word'],
    ['ふたりでスカイリム', 'title-collab-word'],
    ['【逆凸】誰か来て', 'title-collab-word'],
    ['お泊まり雑談', 'title-collab-word'],
    ['【It Takes Two】 Part 1', 'title-collab-word'],
    ['【Among Us】 Who is it', 'title-collab-word'],
  ])('%s → %s', (title, expected) => {
    expect(of(title)).toBe(expected);
  });

  // The hosts also put this hashtag on streams they did alone (#336).
  it.each([
    ['【HITMAN 2】 slap to kill #holoCouncil', null],
    ['＃holocouncil 【HITMAN 2】', null],
    ['＃ｈｏｌｏＣｏｕｎｃｉｌ 【HITMAN 2】', null],
    ['【HITMAN 2】 slap to kill holoCouncil', 'title-collab-word'],
    ['【HITMAN 2】 slap to kill #holoCouncilRelay', 'title-collab-word'],
    // Something invisible in the tag doesn't end it.
    ['【HITMAN 2】 slap to kill #holoCouncil\u200bArt', 'title-collab-word'],
    // The words around the tag don't become "members only".
    ['Members #holoCouncil only', 'title-collab-word'],
    ['【HITMAN 2】 slap to kill #holo Council', 'title-collab-word'],
    ['【HITMAN 2】 slap to kill #holoPromise', 'title-collab-word'],
    ['【COUNCIL MEETING】 In session #holoCouncil', 'title-collab-word'],
    ['【MINECRAFT】 go fast #holoCouncil', 'title-collab-word'],
    ['【SKYRIM】 with a pal #holoCouncil', 'title-collab-word'],
    ['【SKYRIM】 Hello Kaela #holoCouncil', 'title-names-them'],
    ['【SKYRIM】 Hello Zeta #holoCouncil', 'title-names-other'],
  ])('does not count the hashtag #holoCouncil alone: %s → %s', (title, expected) => {
    expect(of(title)).toBe(expected);
  });

  // Each may be on a server, in a call or with a group, even if the title doesn't say so.
  it.each([
    ['Building a barn (open vc!)', 'open vc'],
    ['A quick chat, VC is open', 'vc'],
    ['NEW SERVER!!', 'server'],
    ['サーバー探検', 'さーばー'],
    ['Taking HoloEN to the moon', 'holoen'],
    ['holoEN draws', 'holoen'],
    ['The EN house', 'en'],
    ['【RUST】 Hello', 'rust'],
    ['【OVERWATCH 2】 one more', 'overwatch'],
    ['【PALWORLD】 Pals', 'palworld'],
    ['【DOTA 2】 Again', 'dota'],
    ['【Pokémon Unite】 Ranked', 'unite'],
    ["【KOBO'S GAME NIGHT】", 'game night'],
    ['【MINECRAFT】 The tree', 'minecraft'],
    ['マイクラ建築', 'まいくら'],
    ['【HOLOCURE】 One more run', 'holocure'],
    ['【GeoGuessr】 Where am I', 'geoguessr'],
    ['【Civilization V】 One more turn', 'civilization'],
    ['Doodling and Hanging Out', 'hanging out'],
    ['Rainy day karaoke', 'karaoke'],
    ['Team2 practice', 'team'],
    ['【NEW OUTFIT REVEAL】', 'reveal'],
    ['【Cover Release】 New one', 'cover'],
    ['【歌ってみた】 新しい曲', '歌ってみた'],
  ])('keeps everyone for %s, and says that "%s" matched', (title, word) => {
    const stream = { title, startedAt: day(0), hostId: KOBO };
    expect(titleSign(stream, person(KAELA), ROSTER)).toEqual({
      reason: 'title-collab-word',
      detail: word,
    });
  });

  it.each([
    'Discovering a rusty reunited observer',
    'The unity of trust',
    'Skyrim then recording',
  ])('does not find the new words inside others: %s', (title) => {
    expect(of(title)).toBeNull();
  });

  describe('after Sana graduated', () => {
    const LATER = '2022-07-31T15:00:00.000Z'; // August 1 in Japan
    const LAST_DAY = '2022-07-31T14:59:59.000Z';
    const WEAK = [
      'Relaxing with you',
      'Relaxing w/ tea',
      'My birthday stream',
      '【MINECRAFT】 NEW SERVER',
      '【MINECRAFT】 Digging (open vc)',
      '【RUST】 Hello',
      '【Mario Kart 8DX】 Racing',
      '【Nintendo Switch Sports】 Bowling',
    ];

    it.each(WEAK)('does not keep her for "%s", but everyone else', (title) => {
      expect(of(title, SANA, KRONII, LATER)).toBeNull();
      expect(of(title, SANA, KRONII, LAST_DAY)).toBe('title-collab-word');
      for (const { id } of ROSTER) {
        // The others' names aren't in these titles, so only the word can keep them.
        if (id !== SANA) expect(of(title, id, KRONII, LATER), id).toBe('title-collab-word');
      }
    });

    it.each([
      ['【MINECRAFT】 Council server', 'council'],
      ['【PALWORLD】 EN SERVER', 'en'],
      ['holoEN Minecraft', 'holoen'],
      ['Birthday cover', 'cover'],
      ['【歌ってみた】 誕生日', '歌ってみた'],
      ['1 YEAR ANNIVERSARY with a cake', 'anniversa'],
      ['The Debut (and more)', 'debut'],
      ['Minecraft collab', 'collab'],
      ['Birthday with special guests', 'guest'],
      ['Minecraft with friends', 'friends'],
      ['Birthday, and all are in the call', 'in the call'],
      ['Birthday totsu', 'totsu'],
      ['BIRTHDAY surprise calls', 'surprise calls'],
    ])('still keeps her for "%s", because of "%s"', (title, detail) => {
      const stream = { title, startedAt: LATER, hostId: KRONII };
      expect(titleSign(stream, person(SANA), ROSTER)).toEqual({
        reason: 'title-collab-word',
        detail,
      });
    });

    it('still keeps her for her name, and for the names of others', () => {
      expect(of("Minecraft: Sana's Tower", SANA, KRONII, LATER)).toBe('title-names-them');
      expect(of('Minecraft with Calli', SANA, KRONII, LATER)).toBe('title-names-other');
    });

    it('is about nobody else, and has the day of the announcement', () => {
      for (const { id } of ROSTER) expect(isAfterGraduation(id, day(0))).toBe(id === SANA);
      const ended = ENDED_ACTIVITIES.find(({ talentId }) => talentId === SANA);
      expect(AFTER_GRADUATION.lastDay).toBe(ended?.endedOn);
    });

    it('does not turn off any rule for the description', () => {
      const lines = ['Minecraft with a friend'];
      expect(sign(lines, SANA, [], KRONII)).toBe('description-collab-word');
      expect(sign(['Sana was here'], SANA, others(), KRONII)).toBe('description-names-them');
      expect(sign(['Open VC, hop in'], SANA, [], KRONII)).toBe('description-collab-word');
    });
  });

  it.each(['KroMei time', 'The Owl is here', 'Kronii+Owl'])('knows who %s means', (title) => {
    expect(of(title, 'nanashi-mumei', KRONII)).toBe('title-names-them');
  });

  it('does not take the full name of a host for someone else', () => {
    for (const id of Object.keys(NICKNAMES)) {
      const { name, nameJp } = person(id);
      const others = ROSTER.filter((p) => p.id !== id);
      const wrong = others.filter((p) => mentions(`${name} ${nameJp}`, p)).map((p) => p.id);
      // The two sisters share a surname, and their channel isn't handled here.
      expect(
        wrong.filter((p) => !p.endsWith('-abyssgard')),
        id,
      ).toEqual([]);
    }
  });

  it('keeps the people a nickname in the title means', () => {
    expect(of('青くんのお部屋', 'hiodoshi-ao', 'juufuutei-raden')).toBe('title-names-them');
    expect(of('FUWAMOCO visits the archive!', 'mococo-abyssgard', 'shiori-novella')).toBe(
      'title-names-them',
    );
  });
});

describe('descriptionSign', () => {
  const plain = ['Building a new roof', '', ...FOOTER];

  it('has no reason to keep someone who is only in the repeated block', () => {
    expect(sign(plain, ZETA)).toBeNull();
    expect(sign(plain, KAELA)).toBeNull();
  });

  it('has no reason to keep someone the description never names', () => {
    expect(sign(['Building a new roof today'], KAELA, [])).toBeNull();
    expect(sign([], KAELA, [])).toBeNull();
  });

  // The cases that broke the filter dropped in #347. Each has the usual block below it.
  it.each([
    [
      'a long heading with guests',
      ['Guests joining me for this Minecraft stream (their channels are listed below):'],
    ],
    ['Japanese views', ['各視点はこちら']],
    ['mabar bareng holoH3ro', ['Hari ini kita mabar bareng holoH3ro!']],
    ['Other POVs:', ['Other POVs:']],
    ['Joining me:', ['Joining me:']],
    ['Main bareng:', ['Main bareng:']],
    ['collab text far from the block', ['Collab time with my two sisters!', '', 'Rules', 'Tags']],
    ['adventure buddies', ['Follow my adventure buddies!']],
    ['the generation', ['Kobo Kanaeru & hololive ID 3rd Gen']],
  ])('keeps everyone when it has %s', (_, intro) => {
    for (const lines of [
      [...intro, ...PROFILES],
      [...intro, '', ...PROFILES],
      [...intro, '', ...FOOTER],
      [...FOOTER, '', ...intro],
    ]) {
      for (const id of [ZETA, KAELA]) expect(sign(lines, id)).not.toBeNull();
    }
  });

  it('keeps someone with a youtu.be link to their view, whatever the words are', () => {
    const lines = [
      'Watch it from here',
      '【Vestia Zeta】',
      'YouTube: https://youtu.be/abcdefghijk',
      ...PROFILES.slice(1, 3),
      ...PROFILES.slice(3),
      'YouTube: https://youtu.be/lmnopqrstuv',
    ];
    expect(sign(lines, ZETA)).not.toBeNull();
    expect(sign(lines, KAELA)).not.toBeNull();
    // Also below a block that is otherwise the usual one.
    const usual = [...FOOTER.slice(0, 9), 'https://youtu.be/lmnopqrstuv'];
    expect(sign(usual, KAELA)).toBe('description-names-them');
  });

  it('keeps people called by a nickname outside the block', () => {
    const intro = ['青くんとゲーム'];
    expect(sign(intro, 'hiodoshi-ao', others(), 'juufuutei-raden')).toBe('description-names-them');
    expect(
      sign(['FUWAMOCO visits the archive!'], 'mococo-abyssgard', others(), 'shiori-novella'),
    ).toBe('description-names-them');
  });

  it.each([
    'Starring:',
    'Voices:',
    "Tonight's stars",
    'Calli',
    // Often only the host's own words, but they could be about guests.
    'Building a new roof today',
  ])('keeps someone when "%s" is new above an ordinary list of links', (above) => {
    const block = [
      'Be kind',
      'Support:',
      'Kaela Kovalskia',
      'Twitter: https://twitter.com/kaelakovalskia',
    ];
    const compared = weekly(10, () => block);
    expect(sign(['A quiet story', ...block], KAELA, compared)).toBeNull();
    expect(sign([above, ...block], KAELA, compared)).not.toBeNull();
    expect(sign([above, 'A quiet story', ...block], KAELA, compared)).not.toBeNull();
  });

  it('cannot tell when the heading above the names is a new one, even without a known word', () => {
    const lines = ['Look who is here', '', ...PROFILES];
    expect(sign(lines, ZETA)).not.toBeNull();
    expect(sign(lines, KAELA)).toBe('block-not-links');
  });

  it('keeps a guest list that the host repeats', () => {
    const footer = ['Be kind.', 'Guests of this series:', ...PROFILES];
    expect(sign(['Part 99', ...footer], KAELA, others(8, footer))).toBe('block-is-guest-list');
  });

  it.each([
    '本日のお相手',
    "Tonight's lineup:",
    'Pemain:',
    '▼メンバー',
    'Support them:',
    'The gang',
  ])('keeps everyone under the repeated heading %s, which is not clearly about links', (heading) => {
    const block = ['Be kind.', heading, ...PROFILES];
    for (const id of [ZETA, KAELA]) {
      expect(
        sign(
          ['Week 99', ...block],
          id,
          weekly(10, () => block),
        ),
      ).not.toBeNull();
    }
  });

  it('keeps everyone when the heading changes and someone of another generation is first', () => {
    const block = (i: number) => [
      'Be kind.',
      `Episode ${i} gang`,
      '【Usada Pekora】',
      'Twitter: https://twitter.com/usadapekora',
      ...PROFILES,
    ];
    for (const id of [ZETA, KAELA]) {
      expect(sign(['Week 99', ...block(99)], id, weekly(10, block))).not.toBeNull();
    }
    // Also when only the line above a real heading for links changes.
    const above = (i: number) => [`Rule ${i}: be kind`, 'Links', ...PROFILES];
    expect(sign(['Week 99', ...above(99)], KAELA, weekly(10, above))).toBe('block-heading-changes');
  });

  it('counts a collab line that is repeated without its neighbours', () => {
    const lines = (i: number) => [`Intro ${i}`, 'Guests tonight', `Something else ${i}`];
    expect(sign(lines(99), KAELA, weekly(10, lines))).toBe('description-collab-word');
    const fixed = () => ['Hello', 'Guests tonight', 'Bye'];
    expect(sign(['Week 99', ...fixed()], KAELA, weekly(10, fixed))).toBe('block-is-guest-list');
  });

  it.each([
    'Playing with Kaela',
    'Kaela and I play together',
    'Minecraft, Kaela',
  ])('does not take "%s" above a link to something else for a profile', (line) => {
    const block = ['Hello', 'Links', line, 'https://x.com/event_account', 'Bye'];
    expect(
      sign(
        ['Week 99', ...block],
        KAELA,
        weekly(10, () => block),
      ),
    ).not.toBeNull();
  });

  it('keeps someone who is played with, even above a link to their own page', () => {
    const own = ['Hello', 'Links', 'Playing with Kaela', 'https://x.com/kaelakovalskia', 'Bye'];
    expect(
      sign(
        ['Week 99', ...own],
        KAELA,
        weekly(10, () => own),
      ),
    ).toBe('block-is-guest-list');
    const oneLine = ['Links', 'Playing with Kaela https://x.com/kaelakovalskia', 'Bye'];
    expect(
      sign(
        ['Week 99', ...oneLine],
        KAELA,
        weekly(10, () => oneLine),
      ),
    ).toBe('block-is-guest-list');
    const tonight = ['Hello', 'Links', 'Tonight: Kaela https://twitter.com/kaelakovalskia'];
    expect(
      sign(
        ['Week 99', ...tonight],
        KAELA,
        weekly(10, () => tonight),
      ),
    ).toBe('block-is-guest-list');
    // Such a line isn't an entry to look past when looking for the heading, either.
    for (const line of ['Playing with Zeta', 'Tonight: Zeta']) {
      const above = ['Hello', 'Links', line, ...PROFILES.slice(3)];
      expect(
        sign(
          ['Week 99', ...above],
          KAELA,
          weekly(10, () => above),
        ),
      ).toBe('block-is-guest-list');
    }
  });

  it.each([
    ['The gang', '見出しにリンクを表す言葉がない'],
    ['holoCouncil', '見出しがグループの名前で、リンクを表す言葉がない'],
    ['Links of today', '見出しにリンクを表す言葉があるが'],
    ['【Vestia Zeta】', '名前の上に見出しがない'],
  ])('says what is missing when the heading is %s', (heading, detail) => {
    const block = [heading, ...PROFILES];
    const result = descriptionSign(
      video('target', block),
      person(KAELA),
      KOBO,
      ROSTER,
      weekly(10, () => block),
    );
    expect(result.reason).toBe('block-not-links');
    expect(result.detail).toContain(detail);
  });

  it.each([
    ['https://x.com/kaelakovalskia', true],
    ['https://www.instagram.com/kaelakovalskia/?hl=en', true],
    ['twitter.com/kaelakovalskia', true],
    ['Twitter: @kaelakovalskia', true],
    ['https://www.youtube.com/@KaelaKovalskia', true],
    [`https://www.youtube.com/channel/${person(KAELA).channelId}`, true],
    ['https://x.com/event_account?name=Kaela', false],
    ['https://x.com/event_account#Kaela', false],
    ['https://x.com/event_account/Kaela', false],
    ['https://x.com/?name=Kaela', false],
    [`https://www.youtube.com/channel/UCother?from=${person(KAELA).channelId}`, false],
    ['https://event.example/?next=https://x.com/kaelakovalskia', false],
    ['https://x.com.event.example/kaelakovalskia', false],
    ['https://x.com/%E0%A4%A/kaela', false],
  ])('takes %s for a link to their page: %s', (link, isTheirs) => {
    const block = ['Hello', 'Links', '【Kaela Kovalskia】', link, 'Bye'];
    const reason = sign(
      ['Week 99', ...block],
      KAELA,
      weekly(10, () => block),
    );
    expect(reason).toBe(isTheirs ? null : 'block-not-links');
  });

  it('needs a link to their page: a bare @name is how guests are called', () => {
    const block = ['Hello', 'Support:', 'Kaela Kovalskia', '@kaelakovalskia', 'Bye'];
    expect(
      sign(
        ['Week 99', ...block],
        KAELA,
        weekly(10, () => block),
      ),
    ).toBe('block-not-links');
  });

  it.each([
    'kaela_fans',
    'kaela',
    'KaelaClips',
    'kaelakovalskia_fans',
    'kaelakovalskiaclips',
    'thekaelakovalskia',
    'kaelakovalskia_en',
    'kaelakovalskia1',
    'kaela.kovalskia',
  ])('does not take the account %s for theirs', (handle) => {
    for (const link of [`https://x.com/${handle}`, `Twitter: @${handle}`]) {
      const block = ['Hello', 'Links', '【Kaela Kovalskia】', link, 'Bye'];
      expect(
        sign(
          ['Week 99', ...block],
          KAELA,
          weekly(10, () => block),
        ),
      ).not.toBeNull();
    }
  });

  it('takes a full name, also with the branch, for their own account', () => {
    const own = (handle: string, id: string) =>
      isOwnHandle(handle, person(id).name, person(id).generation);
    expect(own('nanashimumei_en', 'nanashi-mumei')).toBe(true);
    expect(own('ayunda_risu', 'ayunda-risu')).toBe(true);
    expect(own('@TsukumoSana', SANA)).toBe(true);
    expect(own('irys_en', 'irys')).toBe(true);
    // One word is easy to take, so it isn't enough.
    expect(own('irys', 'irys')).toBe(false);
    expect(own('tsukumosana', KRONII)).toBe(false);
  });

  it('keeps someone whose link leads to their stream, also below a heading for links', () => {
    const live = 'https://www.youtube.com/@KaelaKovalskia/live';
    const block = ['Hello', 'Links', '【Kaela Kovalskia】', live, 'Bye'];
    expect(
      sign(
        ['Week 99', ...block],
        KAELA,
        weekly(10, () => block),
      ),
    ).toBe('description-names-them');
  });

  it('does not take a post for their page', () => {
    const link = 'https://x.com/kaelakovalskia/status/1';
    const block = ['Hello', 'Links', '【Kaela Kovalskia】', link, 'Bye'];
    expect(
      sign(
        ['Week 99', ...block],
        KAELA,
        weekly(10, () => block),
      ),
    ).toBe('block-not-links');
  });

  describe('a list of the whole generation', () => {
    const FAUNA = 'ceres-fauna';
    const MATES = [SANA, KRONII, 'nanashi-mumei', 'hakos-baelz'];
    const HANDLES: Record<string, string> = {
      [SANA]: 'tsukumosana',
      [KRONII]: 'ourokronii',
      'nanashi-mumei': 'nanashimumei_en',
      'hakos-baelz': 'hakosbaelz',
    };
    const entry = (id: string, n: number): string[] => [
      person(id).name,
      `[YouTube] https://short.example/${n}`,
      `[Twitter] https://twitter.com/${HANDLES[id]}`,
    ];
    const ROW = '━━━━━━━━';
    const PAGE = 'https://twitter.com/ceresfauna';
    // The shape on real pages, with invented words: another section, a heading of only the
    // platform, the link, the bare handle, a row of symbols.
    const HOST = ['Hashtags', 'Art: #example', '', '✿ Twitter ✿', PAGE, '@ceresfauna', ''];
    const list = (ids = MATES) => ids.flatMap(entry);
    const all = (block: string[], intro = ['Relaxing by the sea']) =>
      MATES.map((id) =>
        sign(
          [...intro, ...block],
          id,
          weekly(10, () => block),
          FAUNA,
        ),
      );
    const NOBODY = [null, null, null, null];

    it('is known by its shape, below the own page of the host', () => {
      expect(all([...HOST, ROW, ...list(), ROW, 'Thanks for reading'])).toEqual(NOBODY);
      expect(all(['Be kind', 'TWITTER', PAGE, ROW, ...list()])).toEqual(NOBODY);
      expect(all(['Be kind', 'My links', PAGE, '@ceresfauna', ...list()])).toEqual(NOBODY);
    });

    it.each([
      ['no page of the host', ['Be kind', 'Twitter']],
      ['only a short link', ['Be kind', 'Twitter', 'https://short.example/me']],
      ['the page of someone else', ['Be kind', 'Twitter', 'https://twitter.com/event']],
      ['the handle of someone else', ['Be kind', 'Twitter', PAGE, '@event']],
      ['no heading', ['Be kind', PAGE]],
      ['nothing above', [PAGE]],
    ])('is not one with %s above it', (_, top) => {
      for (const reason of all([...top, ROW, ...list()])) expect(reason).not.toBeNull();
    });

    it.each([
      'VC Twitter',
      'On stream:',
      'Playing in the server (Twitter)',
      'Voices (Twitter)',
      'Council Twitter',
      'Follow the girls on Twitter',
    ])('needs a heading of only the platform, not "%s"', (heading) => {
      for (const reason of all(['Be kind', heading, PAGE, '@ceresfauna', ROW, ...list()])) {
        expect(reason).not.toBeNull();
      }
    });

    it.each([
      'Playing with',
      'With me today',
      'My friends',
      'In the call',
      'Council',
      'Guests',
      "Tonight's stars",
      'Calli and me',
      'Voices',
      'Appearing',
      'Starring:',
      'The gang',
    ])('keeps everyone when "%s" is above the heading', (above) => {
      const gaps = [
        [],
        ['https://example.com/page'],
        ['🎮'],
        ['🎮', '✿', 'Art: #example', 'https://example.com/page', 'Be kind', 'Rules'],
      ];
      for (const between of gaps) {
        const block = [above, ...between, 'Twitter', PAGE, '@ceresfauna', ROW, ...list()];
        for (const reason of all(block)) expect(reason).not.toBeNull();
      }
    });

    it.each([
      'Starring:',
      'Voices:',
      'Appearing',
      'The gang',
      "Tonight's guests",
      "Tonight's stars",
    ])('keeps everyone when "%s" is new, above lines that are repeated', (above) => {
      const usual = ['Art: #example', 'Be kind', 'Rules'];
      for (const heading of ['Twitter', 'My links']) {
        for (const between of [1, 2, 3]) {
          // With only Twitter links, "My links" is also a heading of the other kind of list.
          const links = list().filter((line) => !line.startsWith('[YouTube]'));
          const block = [...usual.slice(-between), heading, PAGE, '@ceresfauna', ROW, ...links];
          expect(all(block)).toEqual(NOBODY);
          for (const reason of all(block, [above])) expect(reason).not.toBeNull();
          // Other new lines in between don't push it out of sight.
          const more = [above, 'A', 'quiet', 'long', 'story', 'here'];
          for (const reason of all(block, more)) expect(reason).not.toBeNull();
        }
      }
    });

    it.each([
      'https://instagram.com/ourokronii/?next=https://x.com/event',
      'https://x.com/event?next=https://twitter.com/ourokronii',
      'https://x.com/event(https://twitter.com/ourokronii',
      'https://x.com.example.com/ourokronii',
      'https://twitter.com/ourokronii/status/1',
    ])('reads the host and the account of each link: %s', (url) => {
      const block = [...HOST, ROW, ...list().with(5, `[Twitter] ${url}`)];
      for (const reason of all(block)) expect(reason).not.toBeNull();
    });

    it('needs four different mates in a row', () => {
      const short = MATES.slice(1);
      const block = [...HOST, ROW, ...list(short)];
      for (const lines of [block, [...block, ...entry(KRONII, 9)]]) {
        const compared = weekly(10, () => lines);
        for (const id of short) {
          expect(sign(['New', ...lines], id, compared, FAUNA)).toBe('block-not-links');
        }
      }
    });

    it.each([
      ['a text between them', (b: string[]) => b.toSpliced(6, 0, 'She sings well')],
      ['a text at a name', (b: string[]) => b.with(6, 'Nanashi Mumei is great')],
      ['an account of fans', (b: string[]) => b.with(8, '[Twitter] https://x.com/mumei_fans')],
      ['the account of someone else', (b: string[]) => b.with(8, b[5])],
      ['no Twitter link', (b: string[]) => b.toSpliced(8, 1)],
      ['a text next to a link', (b: string[]) => b.with(7, `${b[7]} she is live`)],
    ])('is not one with %s', (_, change) => {
      for (const reason of all([...HOST, ROW, ...change(list())])) expect(reason).not.toBeNull();
    });

    it.each([
      'Guests',
      'Guests:',
      'ゲスト',
      "Tonight's stars",
      'Playing with',
      'Council',
      '#holoCouncil',
      'The gang',
      'Look who is here',
      'Calli and her Twitter',
    ])('keeps four people under "%s", new or repeated', (heading) => {
      const block = [...HOST, ROW, heading, ...list()];
      for (const reason of all(block)) expect(reason).not.toBeNull();
      const usual = [...HOST, ROW, ...list()];
      for (const id of MATES) {
        const compared = weekly(10, () => usual);
        expect(sign(['New', ...block], id, compared, FAUNA)).not.toBeNull();
      }
    });

    it('is not stopped by ordinary text above the heading', () => {
      const top = [
        'Be kind to each other',
        'No spam, please',
        'Members only streams: Fridays',
        '🎮',
      ];
      expect(all([...top, ...HOST, ROW, ...list()])).toEqual(NOBODY);
    });

    it.each([
      'https://www.youtube.com/@ourokronii/live',
      'https://www.youtube.com/@ourokronii/streams',
      'https://www.youtube.com/c/OuroKronii/live?x=1',
    ])('keeps Kronii when her link leads to her stream: %s', (url) => {
      const block = [...HOST, ROW, ...list().with(4, `[YouTube] ${url}`)];
      for (const reason of all(block)) expect(reason).not.toBeNull();
    });

    it('keeps everyone with a guest word anywhere in the repeated text', () => {
      expect(all([...HOST, ROW, ...list(), 'My guests this year'])).toEqual(
        MATES.map(() => 'block-is-guest-list'),
      );
    });

    it('needs the whole list, and the line above it, in the other videos', () => {
      const usual = [...HOST, ROW, ...list()];
      const compared = weekly(10, () => usual);
      const swapped = [...HOST, ROW, ...list([...MATES].reverse())];
      const other = usual.with(1, 'Art: #another');
      for (const id of MATES) {
        expect(sign(['New', ...swapped], id, compared, FAUNA)).not.toBeNull();
        expect(sign(['New', ...other], id, compared, FAUNA)).toBe('block-heading-changes');
        expect(sign(['New', ...usual], id, compared.slice(0, 4), FAUNA)).toBe('too-few-to-compare');
      }
    });

    it('keeps a real guest who is in the list too, and then everyone', () => {
      const block = [...HOST, ROW, ...list()];
      expect(all(block, ['Kronii is here today'])).toEqual([
        'description-names-other',
        'description-names-them',
        'description-names-other',
        'description-names-other',
      ]);
    });

    it('keeps someone with a video right below their links', () => {
      const block = [...HOST, ROW, ...list(), 'https://youtu.be/abcdefghijk'];
      expect(all(block).at(-1)).not.toBeNull();
      expect(
        sign(
          ['New', ...block],
          'hakos-baelz',
          weekly(10, () => block),
          FAUNA,
        ),
      ).not.toBeNull();
    });
  });

  describe('a line of only this video that introduces people', () => {
    const SUPPORT = ['↓↓↓ Support holoh3ro ↓↓↓', ...PROFILES];
    const HOST_LINKS = ['Twitter', 'https://twitter.com/ceresfauna', '@ceresfauna'];
    const GENERATION = ['tsukumo sana', 'ouro kronii', 'nanashi mumei', 'hakos baelz'].flatMap(
      (name) => [name, `[Twitter] https://twitter.com/${name.replace(' ', '')}`],
    );
    type List = [name: string, links: string[], mateId: string, hostId: string];
    const lists: List[] = [
      ['below a heading', SUPPORT, ZETA, KOBO],
      ['of the whole generation', [...HOST_LINKS, ...GENERATION], SANA, 'ceres-fauna'],
    ];
    const USUAL = ['Art: #example', 'Be kind', 'Rules', 'No spam', 'Have fun'];
    const reasonOf = (list: List, above: string[], repeated: string[], below: string[] = []) => {
      const [, links, mateId, hostId] = list;
      const block = [...repeated, ...links, 'Thanks for reading', 'See you'];
      return sign(
        [...above, ...block, ...below],
        mateId,
        weekly(10, () => block),
        hostId,
      );
    };

    describe.each(lists)('with a list %s', (...list) => {
      it.each([
        'Starring:',
        'Voices:',
        'Appearing',
        'The gang',
        'Talents:',
        '【Talents】',
        'Performers:',
        'Line up',
        'Lineup:',
        'Line-up',
      ])('keeps everyone for "%s", however far above or below', (line) => {
        for (const count of [1, 4, 5]) {
          expect(reasonOf(list, [line], USUAL.slice(0, count))).toBe('description-collab-word');
        }
        expect(reasonOf(list, [], USUAL, [line])).toBe('description-collab-word');
      });

      it.each([
        'Building a house by the sea',
        'Our talents work hard, so be nice',
        // Only a reason right above a list, where it says when the people take part.
        'Tonight I build a house',
      ])('does not keep them for "%s"', (line) => {
        expect(reasonOf(list, [line], USUAL)).toBeNull();
        expect(reasonOf(list, [], USUAL, [line])).toBeNull();
      });
    });
  });

  it('ignores the "with" of a rights notice, and no other word', () => {
    for (const line of [
      'This game is being streamed and monetized after confirming with Example Games.',
      'This game is being streamed after confirming with team17.',
      'This game has been confirmed with © 2020 Example Games Inc.',
      'Music used with permission.',
      'Music used with the kind permission of Example Records',
      'Streamed with approval from Example Games',
      'Streamed in accordance with the guidelines of Example Games',
      'Mod by the OptiFine Team',
    ]) {
      expect(descriptionCollabWord(line), line).toBeNull();
      expect(sign([line, '', ...FOOTER], KAELA), line).toBeNull();
    }
    // The hashtag of the generation is also on streams alone. Right above the list it
    // could be the heading, so there it keeps everyone.
    expect(descriptionCollabWord('#holoCouncil')).toBeNull();
    expect(sign([...FOOTER, '', '#holoCouncil'], KAELA)).toBeNull();
    expect(sign(['#holoCouncil', '', ...FOOTER], KAELA)).toBe('block-not-links');
    for (const [line, word] of [
      ['Playing with a pal', 'with'],
      ['Playing with Bob, used with permission', 'with'],
      ['Playing with Bob used with permission', 'with'],
      ['Collab! This game is being streamed after confirming with Example Games', 'collab'],
      ['This game is being streamed after confirming with the girls', 'with'],
      ['Streamed after confirming with the girls', 'with'],
      ['I can confirm I streamed with a mystery caller', 'with'],
      ['Streamed with permission, playing with the gang', 'with'],
      [
        'This game is being streamed after confirming with two mystery callers that they can play',
        'with',
      ],
      ['This game is being streamed and monetized after confirming with two callers', 'with'],
      ['This game is being streamed after confirming with Bob', 'with'],
      ['Team B, go', 'team'],
      ['Council meeting #holoCouncil', 'council'],
      ['#holoCouncil collab', 'collab'],
      ['With #holoCouncil approval from Example Games', 'with'],
      ['Team2 practice', 'team'],
      ['Team170 practice', 'team'],
      ['Open VC, hop in', 'open vc'],
      ['All four are in the call', 'in the call'],
      ['Voice chat is on', 'voice chat'],
      ['Art by my friends, used with permission', 'friends'],
      ['Confirming with Bob that we play', 'with'],
    ]) {
      expect(descriptionCollabWord(line), line).toBe(word);
    }
  });

  it('says which word matched, and never the line', () => {
    const lines = ['An invented secret with a cat', '', ...FOOTER];
    const result = descriptionSign(video('t', lines), person(KAELA), KOBO, ROSTER, others());
    expect(result).toMatchObject({ reason: 'description-collab-word', detail: 'with' });
    expect(JSON.stringify(result)).not.toMatch(/secret|cat/);
  });

  it('reads nicknames outside the block, of every generation', () => {
    expect(sign(['the owl is here today'], 'nanashi-mumei', others(), KRONII)).toBe(
      'description-names-them',
    );
    expect(sign(['Biboo is here today', '', ...FOOTER], KAELA)).toBe('description-names-other');
  });

  it('needs enough videos, a large enough share of them, and enough days', () => {
    expect(sign(plain, KAELA, others(4))).toBe('too-few-to-compare');
    expect(sign(plain, KAELA, others(5))).toBeNull();
    const without = Array.from({ length: 6 }, (_, i) =>
      video(`none${i}`, [`Other text ${i}`], i + 1),
    );
    expect(sign(plain, KAELA, [...others(5), ...without])).not.toBeNull();
    // Eight videos on two days say nothing: it can be one series.
    expect(sign(plain, KAELA, others(8, FOOTER, 0.2))).not.toBeNull();
  });

  it('never compares a video with itself, or with an empty description', () => {
    const self = Array.from({ length: 9 }, (_, i) => ({
      ...video('target', plain),
      startedAt: day(i * 9),
    }));
    expect(sign(plain, KAELA, self)).toBe('too-few-to-compare');
    const empty = Array.from({ length: 9 }, (_, i) => video(`e${i}`, [''], i * 9));
    expect(sign(plain, KAELA, empty)).toBe('too-few-to-compare');
  });

  it('counts a changed line in the block as new', () => {
    const lines = plain.map((line) =>
      line.includes('instagram.com/kaela') ? `${line} (she is live)` : line,
    );
    expect(sign(lines, KAELA)).not.toBeNull();
  });
});

const stream = (id: string, participantIds: string[], hostId = KRONII): SavedStream => ({
  id,
  title: `Video ${id}`,
  description: null,
  hostId,
  kind: 'collab',
  startedAt: '2023-01-31T20:00:00.000Z',
  participantIds,
});
const decision = (streamId: string, talentId: string, reason: Decision['reason']): Decision => ({
  streamId,
  title: `Video ${streamId}`,
  startedAt: '2023-01-31T20:00:00.000Z',
  hostId: KRONII,
  talentId,
  reason,
  note: '',
});

/** No description on YouTube linked to anything. */
const LINKS = new Map(['v1', 'v2', 'v3'].map((id): [string, string[]] => [id, []]));

describe('linkedVideoIds', () => {
  it.each([
    ['a short link', 'See https://youtu.be/aaaaaaaaaa1?si=share-code-1'],
    ['a link after other settings', 'youtube.com/watch?app=desktop&v=aaaaaaaaaa1&t=5'],
    ['a live one', 'https://www.youtube.com/live/aaaaaaaaaa1'],
    ['a short', 'https://m.youtube.com/shorts/aaaaaaaaaa1'],
    ['an embedded one', 'https://www.youtube-nocookie.com/embed/aaaaaaaaaa1'],
    ['one inside a redirect', 'youtube.com/redirect?q=https%3A%2F%2Fyoutu.be%2Faaaaaaaaaa1'],
    ['one in Japanese text', '本人の視点はこちらhttps://youtu.be/aaaaaaaaaa1です'],
    ['the same one twice', 'youtu.be/aaaaaaaaaa1\nyoutu.be/aaaaaaaaaa1'],
  ])('finds %s', (_, text) => {
    expect(linkedVideoIds(text)).toEqual(['aaaaaaaaaa1']);
  });

  it('never takes a word of the text, or an address that is not of a video', () => {
    const text = [
      'description of holoCouncil',
      'https://www.youtube.com/@somebody_01',
      'https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa',
      'https://youtu.be/much-too-long-for-an-id',
      'https://example.com/watch?v=aaaaaaaaaa1',
    ].join('\n');
    expect(linkedVideoIds(text)).toEqual([]);
  });
});

describe('the plan', () => {
  const FAUNA = 'ceres-fauna';
  const streams = [
    stream('v1', [SANA, KRONII]),
    stream('v2', [FAUNA, KRONII, 'mori-calliope', SANA]),
    stream('v3', [SANA, KRONII]),
  ];
  const repairs = planMateRepairs(
    streams,
    [
      decision('v1', SANA, 'removed'),
      decision('v2', SANA, 'removed'),
      decision('v2', FAUNA, 'removed'),
      decision('v3', SANA, 'gemini-names-them'),
    ],
    LINKS,
  );

  it('decides only about the generation-mates of the host', () => {
    expect(
      matesOn(streams[1], ROSTER)
        .map(({ id }) => id)
        .sort(),
    ).toEqual([FAUNA, SANA]);
    expect(matesOn(stream('x', [SANA, 'mori-calliope'], 'mori-calliope'), ROSTER)).toEqual([]);
  });

  it('only takes people out, and makes a video with only the host solo', () => {
    expect(
      repairs.map(({ streamId, added, removed, after }) => [streamId, added, removed, after]),
    ).toEqual([
      ['v1', [], [SANA], { hostId: KRONII, kind: 'solo', participantIds: [KRONII] }],
      [
        'v2',
        [],
        [SANA, FAUNA],
        { hostId: KRONII, kind: 'collab', participantIds: [KRONII, 'mori-calliope'] },
      ],
    ]);
  });

  it('takes vetoes for a video, or for one person on it', () => {
    const vetoes = parseVetoes(`# from the owner\nv1\n\nv2 ${FAUNA}  # she was there\n`);
    expect(vetoes).toEqual([
      { streamId: 'v1', talentId: null },
      { streamId: 'v2', talentId: FAUNA },
    ]);
    const left = applyVetoes(repairs, vetoes);
    expect(left).toHaveLength(1);
    expect(left[0].removed).toEqual([SANA]);
    expect(left[0].after.participantIds).toEqual([FAUNA, KRONII, 'mori-calliope']);
  });

  it('refuses a veto that matches nothing or cannot be read', () => {
    expect(() => applyVetoes(repairs, parseVetoes('v9'))).toThrow('v9');
    expect(() => applyVetoes(repairs, parseVetoes('v1 ceres-fauna'))).toThrow('v1 ceres-fauna');
    expect(() => parseVetoes('v1 a b')).toThrow('Line 1');
  });

  it('has only a fingerprint of the saved description', () => {
    const text = { ...streams[0], description: 'An invented text' };
    const [repair] = planMateRepairs([text], [decision('v1', SANA, 'removed')], LINKS);
    expect(JSON.stringify(repair)).not.toContain('invented');
    expect(compareWithNow([repair], [text]).changed).toEqual([]);
    for (const description of ['Sana joined me', '', null]) {
      expect(compareWithNow([repair], [{ ...text, description }]).changed).toEqual(['v1']);
    }
  });

  it('sees a length that changed, appeared or went away (#663)', () => {
    const planned = (durationMin?: number | null) =>
      planMateRepairs([{ ...streams[0], durationMin }], [decision('v1', SANA, 'removed')], LINKS);
    const changed = (before: number | null, after: number | null) =>
      compareWithNow(planned(before), [{ ...streams[0], durationMin: after }]).changed;
    expect([changed(90, 90), changed(null, null)]).toEqual([[], []]);
    for (const [before, after] of [
      [90, 91],
      [90, null],
      [null, 90],
      [0, 90],
    ]) {
      expect(changed(before, after)).toEqual(['v1']);
    }
  });

  it('sees which videos changed and which are done', () => {
    const rows = streams.slice(0, 2);
    expect(compareWithNow(repairs, rows)).toEqual({ changed: [], done: [] });
    const moved = [{ ...rows[0], startedAt: '2022-07-31T14:00:00.000Z' }, rows[1]];
    expect(compareWithNow(repairs, moved).changed).toEqual(['v1']);
    expect(compareWithNow(repairs, [{ ...rows[0], title: 'New' }])).toEqual({
      changed: ['v1', 'v2'],
      done: [],
    });
    expect(compareWithNow(repairs, [{ ...rows[0], ...repairs[0].after }, rows[1]]).done).toEqual([
      'v1',
    ]);
  });

  describe('its file', () => {
    const decisions = [
      decision('v1', SANA, 'removed'),
      decision('v2', SANA, 'removed'),
      decision('v2', FAUNA, 'removed'),
      decision('v3', SANA, 'gemini-names-them'),
    ];
    const content = {
      mode: 'preview' as const,
      complete: true,
      target: 'target',
      tables: 'tables',
      createdAt: '2026-12-28T00:00:00.000Z',
      transaction: null,
      source: null,
      repairs,
      decisions,
    };
    const record: MateRecord = newRecord(content);
    /** A file that is whole in itself, with this in place of what a run would write. */
    const read = (change: object, mode: MateRecord['mode'] = 'preview') =>
      parseMateRecord(JSON.stringify(newRecord({ ...content, ...change })), mode, 'target');

    it('reads back', () => {
      expect(read({})).toEqual(record);
    });

    it('is refused when it was made with other rules, but a run can always be undone', () => {
      expect(record.rules).toBe(RULES_VERSION);
      expect(() => read({ rules: 1 })).toThrow('other rules');
      expect(() => read({ rules: undefined })).toThrow('other rules');
      const old = { mode: 'apply', transaction: '42', rules: undefined };
      expect(read(old, 'apply').transaction).toBe('42');
    });

    it('is refused without a length, or with links that are not video ids (#663)', () => {
      const [first, ...rest] = repairs;
      for (const change of [
        { durationMin: undefined },
        { durationMin: '90' },
        { linkedVideoIds: undefined },
        { linkedVideoIds: ['not a video id'] },
      ]) {
        const edited = { repairs: [{ ...first, ...change }, ...rest] };
        expect(() => read(edited)).toThrow('lacks the length or the linked videos');
      }
    });

    it('is refused without the start of a video, or with another one than was reviewed', () => {
      const [first, ...rest] = repairs;
      expect(first.startedAt).toBe('2023-01-31T20:00:00.000Z');
      for (const startedAt of [undefined, '2022-07-31T00:00:00.000Z']) {
        const change = { repairs: [{ ...first, startedAt }, ...rest] };
        expect(() => read(change)).toThrow('reviewed list');
        // But the file of an older run can still be undone.
        expect(read({ ...change, mode: 'apply', transaction: '42' }, 'apply').id).not.toBe('');
      }
    });

    it('is refused when it is partial, or of another run or database', () => {
      expect(() => read({ complete: false })).toThrow('stopped before the end');
      expect(() => read({}, 'apply')).toThrow('"preview" mode');
      expect(() => read({ target: 'other' })).toThrow('another database');
      for (const text of ['not json', 'null', '{}', JSON.stringify({ ...record, tool: 'other' })]) {
        expect(() => parseMateRecord(text, 'preview', 'target')).toThrow('not a file of');
      }
    });

    it('is refused when a change is not a plain removal', () => {
      const [first] = repairs;
      for (const change of [
        { added: ['irys'] },
        { removed: [KRONII] },
        { removed: ['irys'] },
        { removed: [] },
        { after: first.before },
      ]) {
        expect(() => read({ repairs: [{ ...first, ...change }] })).toThrow('plain removal');
      }
      expect(() => read({ repairs: [first, first] })).toThrow('plain removal');
    });

    it('is refused when its changes are not exactly the reviewed ones', () => {
      const other = planMateRepairs(streams, [decision('v2', FAUNA, 'removed')], LINKS);
      const wrong = [
        { decisions: [] },
        { decisions: undefined },
        { decisions: decisions.slice(1) },
        { decisions: [...decisions, decisions[0]] },
        { decisions: [...decisions, decision('v1', SANA, 'video-missing')] },
        { decisions: [{ ...decisions[0], title: 'Another video' }, ...decisions.slice(1)] },
        { repairs: repairs.slice(1) },
        { repairs: [] },
        { repairs: other, decisions: [decision('v2', SANA, 'removed')] },
      ];
      for (const change of wrong) expect(() => read(change)).toThrow('reviewed list');
    });

    it('is refused when anything was edited after the run', () => {
      const edited = JSON.stringify({ ...record, createdAt: '2027-01-01T00:00:00.000Z' });
      expect(() => parseMateRecord(edited, 'preview', 'target')).toThrow('edited');
    });

    it('needs the transaction to be reverted', () => {
      expect(() => read({ mode: 'apply' }, 'apply')).toThrow('transaction');
      expect(read({ mode: 'apply', transaction: '42' }, 'apply').transaction).toBe('42');
    });

    it('keeps the kind of a video that still has others', () => {
      const odd = { ...streams[1], kind: 'solo' as const };
      expect(planMateRepairs([odd], [decision('v2', SANA, 'removed')], LINKS)[0].after.kind).toBe(
        'solo',
      );
    });
  });
});

describe('answerNames', () => {
  it('reads an id, a name or a group as naming the person', () => {
    expect(answerNames([KRONII, SANA], person(SANA))).toBe(true);
    expect(answerNames(['Tsukumo Sana'], person(SANA))).toBe(true);
    expect(answerNames(['hololive EN Council'], person(SANA))).toBe(true);
    expect(answerNames([KRONII, 'ceres-fauna'], person(SANA))).toBe(false);
  });
});

describe('isSoundAnswer', () => {
  it('needs the host, and only ids that exist', () => {
    expect(isSoundAnswer([KRONII, 'ceres-fauna'], KRONII, ROSTER)).toBe(true);
    for (const answer of [[], ['unknown'], ['ceres-fauna'], [KRONII, 'unknown'], ['Ouro Kronii']]) {
      expect(isSoundAnswer(answer, KRONII, ROSTER)).toBe(false);
    }
  });
});

describe("the owner's list of videos", () => {
  const ids = ['aaaaaaaaaa1', 'aaaaaaaaaa2'];
  const video = (id: string, change: Partial<SavedStream> = {}): SavedStream => ({
    ...stream(id, [SANA, KRONII]),
    ...change,
  });

  it('reads one id a line, with comments, blank lines and any line ends', () => {
    const text = `\uFEFF# checked\r\n\r\n${ids[0]}\r\n  ${ids[1]}  # a note\n-_aaaaaaaaa#note # more\n`;
    expect(parseVideoList(text)).toEqual([...ids, '-_aaaaaaaaa']);
  });

  it.each([
    ['nothing', '', 'no video in it'],
    ['only comments', '# aaaaaaaaaa1\n\n', 'no video in it'],
    ['a short id', `${ids[0]}\nshort`, 'line 2 is not a video id'],
    ['a comment inside an id', 'aaaaa#aaaaa1', 'line 1 is not a video id'],
    ['an address', `https://youtu.be/${ids[0]}`, 'line 1 is not a video id'],
    ['two ids on a line', ids.join(' '), 'line 1 is not a video id'],
    ['an id and a talent', `${ids[0]} irys`, 'line 1 is not a video id'],
    ['the same id twice', `${ids[0]}\n\n${ids[0]} # again`, 'line 3 is the same as line 1'],
  ])('refuses a list with %s', (_, text, message) => {
    expect(() => parseVideoList(text)).toThrow(message);
  });

  it('never repeats the text of a wrong file', () => {
    expect(() => parseVideoList('KEY=secret-value')).toThrow(/^(?!.*secret).*$/);
  });

  it('takes only Sana off, whoever the host is and whatever the title says', () => {
    const streams = [
      video(ids[0], { title: 'Collab with Sana', participantIds: [KRONII, 'irys', SANA] }),
      video(ids[1], { hostId: 'gigi-murin', participantIds: ['gigi-murin', SANA] }),
    ];
    const result = decideFromList(ids, streams);
    expect(result).toMatchObject({ leftOut: [], notListed: [] });
    expect(new Set(result.decisions.map(({ reason }) => reason))).toEqual(
      new Set(['on-owner-list']),
    );
    expect(planMateRepairs(streams, result.decisions, LINKS)).toMatchObject([
      { removed: [SANA], after: { kind: 'collab', participantIds: [KRONII, 'irys'] } },
      { removed: [SANA], after: { kind: 'solo', participantIds: ['gigi-murin'] } },
    ]);
  });

  it('leaves out, counts and shows what is not hers to be taken off', () => {
    const early = '2022-07-31T14:59:59.000Z';
    const streams = [
      video('first-day-1', { startedAt: '2022-07-31T15:00:00.000Z' }),
      video('own-video-1', { hostId: SANA }),
      video('too-early-1', { startedAt: early }),
      video('not-on-it-1', { participantIds: [KRONII] }),
      video('not-listed1', { title: 'Another\nvideo' }),
      // The last day is read too, but it isn't after her graduation.
      video('not-listed2', { startedAt: early }),
    ];
    const listed = ['first-day-1', 'own-video-1', 'too-early-1', 'not-on-it-1', 'missing-id1'];
    const result = decideFromList(listed, streams);
    expect(result.decisions.map(({ streamId }) => streamId)).toEqual(['first-day-1']);
    expect(result.leftOut.map(({ id, why }) => [id, why])).toEqual([
      ['own-video-1', 'own-video'],
      ['too-early-1', 'too-early'],
      ['not-on-it-1', 'not-on-it'],
      ['missing-id1', 'missing'],
    ]);
    expect(result.notListed.map(({ id }) => id)).toEqual(['not-listed1']);

    const report = listReport(result, ROSTER).join('\n');
    expect(report).toContain('計画に入れなかった動画（4本）');
    expect(report).toContain('データベースにない: 1本\n  missing-id1\n');
    expect(report).toContain('2022-07-31以前の動画: 1本\n  too-early-1');
    expect(report).toContain('一覧にない動画（1本。変えない）');
    expect(report).toMatch(/not-listed1 {2}2023-\d\d-\d\d {2}.*（ouro-kronii） {2}Another video/);
  });

  it('says in the list to read that it is from the owner, and not from Gemini', () => {
    const streams = [video(ids[0])];
    const { decisions } = decideFromList(ids, streams);
    const repairs = planMateRepairs(streams, decisions, LINKS);
    const plan = { id: 'p', complete: true, decisions, repairs };
    const text = ownerList(plan, ROSTER, [], ['the rest']);
    expect(text).toContain('どれも: オーナーが確認した一覧にある');
    expect(text).not.toContain(REASONS.removed.text);
    expect(text).toMatch(/the rest$/);
    expect(text).not.toContain('変えないものの例');
  });

  describe('in a plan that was edited', () => {
    const read = (row: SavedStream, talentId = SANA) => {
      const { id: streamId, title, startedAt, hostId } = row;
      const about = { streamId, title, startedAt, hostId, talentId };
      const decisions = [{ ...about, reason: 'on-owner-list' as const, note: '' }];
      const record = newRecord({
        mode: 'preview',
        complete: true,
        target: 'target',
        tables: 'tables',
        createdAt: '',
        transaction: null,
        source: 'list.txt',
        repairs: planMateRepairs([row], decisions, LINKS),
        decisions,
      });
      return parseMateRecord(JSON.stringify(record), 'preview', 'target');
    };

    it('is a reason for her, on the later video of someone else', () => {
      expect(read(video(ids[0])).repairs).toHaveLength(1);
    });

    it.each([
      ['someone else', video(ids[0], { participantIds: [KRONII, 'irys'] }), 'irys'],
      ['an earlier video', video(ids[0], { startedAt: '2022-07-31T14:59:59.000Z' }), SANA],
      ['a video without a real date', video(ids[0], { startedAt: 'later' }), SANA],
    ])('is no reason for %s', (_, row, talentId) => {
      expect(() => read(row, talentId)).toThrow('not a reason');
    });

    it('is never mixed with a removal for another reason', () => {
      const rows = ids.map((id) => video(id));
      const decisions = rows.map(({ id, title, startedAt, hostId }, i) => ({
        ...{ streamId: id, title, startedAt, hostId, talentId: SANA, note: '' },
        reason: i === 0 ? ('on-owner-list' as const) : ('removed' as const),
      }));
      const record = newRecord({
        mode: 'preview',
        complete: true,
        target: 'target',
        tables: 'tables',
        createdAt: '',
        transaction: null,
        source: 'list.txt',
        repairs: planMateRepairs(rows, decisions, LINKS),
        decisions,
      });
      expect(() => parseMateRecord(JSON.stringify(record), 'preview', 'target')).toThrow('mixes');
    });

    it('is no reason for her own video', () => {
      expect(() => read(video(ids[0], { hostId: SANA }))).toThrow('plain removal');
    });
  });
});

describe('ownerList', () => {
  const decisions = [
    decision('v1', SANA, 'removed'),
    ...Array.from({ length: 30 }, (_, i) => decision(`t${i}`, SANA, 'title-collab-word')),
    decision('m1', SANA, 'video-missing'),
    decision('s1', SANA, 'stopped'),
  ];

  it('shows some of every reason, up to the limit', () => {
    const examples = pickExamples(decisions);
    expect(examples).toHaveLength(20);
    expect(examples.map(({ streamId }) => streamId)).toContain('m1');
    expect(examples.map(({ streamId }) => streamId)).not.toContain('s1');
  });

  it('has no reason for removing anyone when nobody is removed', () => {
    const kept = [decision('t1', SANA, 'title-collab-word')];
    const plan = { id: 'p', complete: true, decisions: kept, repairs: [] };
    const text = ownerList(plan, ROSTER, []);
    expect(text).toContain('外す人（動画 0本、0件）\nなし');
    expect(text).not.toContain('どれも');
    expect(text).not.toContain(REASONS.removed.text);
  });

  it('counts the finer causes under their reason', () => {
    const detailed = ['a', 'b', 'b'].map((detail, i) => ({
      ...decision(`d${i}`, SANA, 'block-not-links'),
      detail,
    }));
    const text = ownerList(
      { id: 'p', complete: true, decisions: detailed, repairs: [] },
      ROSTER,
      [],
    );
    expect(text).toMatch(/3件: .*\n {4}うち2件: b\n {4}うち1件: a/);
  });

  it('has one entry for a video, with who goes and who stays', () => {
    const FAUNA = 'ceres-fauna';
    const both = [
      { ...decision('v2', SANA, 'removed'), note: 'note A' },
      { ...decision('v2', FAUNA, 'removed'), note: 'note B' },
      { ...decision('v1', SANA, 'removed'), note: 'note A' },
    ];
    const streams = [
      stream('v2', [SANA, FAUNA, KRONII, 'mori-calliope']),
      stream('v1', [SANA, KRONII]),
    ];
    const repairs = planMateRepairs(streams, both, LINKS);
    const text = ownerList({ id: 'p', complete: true, decisions: both, repairs }, ROSTER, []);
    expect(text).toContain('外す人（動画 2本、3件）');
    expect(text.match(/watch\?v=v2/g)).toHaveLength(1);
    expect(text).toMatch(
      /外す人: .*tsukumo-sana）、.*ceres-fauna）\n {3}残る人: .*mori-calliope）\n/,
    );
    expect(text).toMatch(/根拠（.*tsukumo-sana））: note A\n {3}根拠（.*ceres-fauna））: note B/);
    expect(text).toMatch(/残る人: 配信者だけ（1人の配信になる）\n {3}根拠: note A/);
  });

  it('has the date in Japan, the link, the person and the counts, in plain text', () => {
    const repairs = planMateRepairs([stream('v1', [SANA, KRONII])], decisions, LINKS);
    const text = ownerList({ id: 'plan-1', complete: true, decisions, repairs }, ROSTER, ['about']);
    expect(text).toContain('計画の番号: plan-1');
    expect(text).toContain('日付: 2023-02-01');
    expect(text).toContain('https://www.youtube.com/watch?v=v1');
    expect(text).toContain('外す人: 九十九佐命（tsukumo-sana）');
    expect(text).toContain('30件: 題名に、グループやコラボを表す言葉がある');
    expect(text).toContain('1人の配信になる動画 1本');
    expect(text).not.toMatch(/途中で止まった結果|^#|\*\*|<\w+>/m);
    expect(ownerList({ id: 'plan-1', complete: false, decisions, repairs }, ROSTER, [])).toContain(
      '書き込みに使えません',
    );
  });
});

it('reads repeated words such as collab in any script', () => {
  expect(lineHintsAtCollab('ゲスト：')).toBe(true);
  expect(lineHintsAtCollab('メンバーシップはこちら')).toBe(false);
});
