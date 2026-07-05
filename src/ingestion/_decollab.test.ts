import { describe, expect, it } from 'vitest';
import { hasCoverMarker, hasDuetMarker, stripPhantomParticipants } from './_decollab';

// Real titles drawn from the production DB audit, mapped to a tiny name lookup.
const NAMES: Record<string, string[]> = {
  hajime: ['Todoroki Hajime', '轟はじめ'],
  botan: ['Shishiro Botan', '獅白ぼたん', 'ぼたん'],
  hakos: ['Hakos Baelz'],
  mori: ['Mori Calliope'],
  nene: ['Momosuzu Nene', '桃鈴ねね'],
  suisei: ['Hoshimachi Suisei', '星街すいせい'],
  miko: ['Sakura Miko', 'さくらみこ'],
  marine: ['Houshou Marine', '宝鐘マリン'],
  towa: ['Tokoyami Towa', '常闇トワ'],
  mio: ['Ookami Mio', '大神ミオ'],
  pekora: ['Usada Pekora', '兎田ぺこら'],
  lamy: ['Yukihana Lamy', '雪花ラミィ'],
};
const lookup = (id: string): readonly string[] => NAMES[id] ?? [];

describe('hasCoverMarker', () => {
  it('matches cover / dance performance markers', () => {
    expect(hasCoverMarker('踊ってみた Go-Getters by Mori Calliope')).toBe(true);
    expect(hasCoverMarker('ビビデバ / 星街すいせい full covered by ねね')).toBe(true);
    expect(hasCoverMarker('晩餐歌 / 常闇トワ × 大神ミオ (cover)')).toBe(true);
  });

  it('does NOT match ordinary game / chat / bare "dance" titles', () => {
    expect(hasCoverMarker('【Minecraft】ホロフルパで建築！')).toBe(false);
    expect(hasCoverMarker('ししらみでわたあまダンス！ #shorts')).toBe(false); // bare "ダンス"
    expect(hasCoverMarker('雑談：今日の出来事')).toBe(false);
  });
});

describe('hasDuetMarker', () => {
  it('matches duet / co-performer markers', () => {
    expect(hasDuetMarker('常闇トワ × 大神ミオ')).toBe(true);
    expect(hasDuetMarker('APEX with TOWA')).toBe(true);
    expect(hasDuetMarker('original song feat. someone')).toBe(true);
  });

  it('does NOT match a solo source-credit title', () => {
    expect(hasDuetMarker('踊ってみた Go-Getters by Mori Calliope')).toBe(false);
  });
});

describe('stripPhantomParticipants', () => {
  it('strips a credited source artist from a cover/dance title (→ solo)', () => {
    // host hajime danced to Botan's song; Botan does not appear.
    expect(
      stripPhantomParticipants(
        'ぼたん先輩のHOLD ME 踊ってみた',
        'hajime',
        ['hajime', 'botan'],
        lookup,
      ),
    ).toEqual(['hajime']);

    expect(
      stripPhantomParticipants(
        '踊ってみた Go-Getters by Mori Calliope #shorts',
        'hakos',
        ['hakos', 'mori'],
        lookup,
      ),
    ).toEqual(['hakos']);

    expect(
      stripPhantomParticipants(
        'ビビデバ / 星街すいせい full covered by ねね',
        'nene',
        ['nene', 'suisei'],
        lookup,
      ),
    ).toEqual(['nene']);
  });

  it('keeps a multi-performer cover credited as a list (covered by A＆B)', () => {
    // Nene & Lamy both covered the song; "＆" links two co-performers.
    expect(
      stripPhantomParticipants(
        'ヒトリゴト // covered by 桃鈴ねね＆雪花ラミィ【歌ってみた】',
        'lamy',
        ['lamy', 'nene'],
        lookup,
      ),
    ).toEqual(['lamy', 'nene']);
  });

  it('keeps a "・"-separated performer list inside a credit bracket', () => {
    expect(
      stripPhantomParticipants(
        'シル・ヴ・プレジデント【星街すいせい・桃鈴ねね】踊ってみた',
        'suisei',
        ['suisei', 'nene'],
        lookup,
      ),
    ).toEqual(['suisei', 'nene']);
  });

  it('keeps a "/"-separated group cover even when a name is isolated-looking', () => {
    expect(
      stripPhantomParticipants(
        'チューリングラブ /Cover 湊あくあ/猫又おかゆ',
        'aqua',
        ['aqua', 'okayu'],
        (id) =>
          id === 'aqua'
            ? ['Minato Aqua', '湊あくあ']
            : id === 'okayu'
              ? ['Nekomata Okayu', '猫又おかゆ']
              : [],
      ),
    ).toEqual(['aqua', 'okayu']);
  });

  it('still strips an isolated source artist past a credited host (covered by host)', () => {
    // suisei is the original artist (after "/"); ねね is the host doing the cover.
    expect(
      stripPhantomParticipants(
        'ビビデバ / 星街すいせい full covered by 桃鈴ねね',
        'nene',
        ['nene', 'suisei'],
        lookup,
      ),
    ).toEqual(['nene']);
  });

  it('keeps a performer credited beside a NON-participant roster member', () => {
    // Koyori hosts; Marine danced with her, but Koyori is the host (not a co).
    // Koyori's name appears twice (hashtag + bracket); the bracket occurrence is
    // adjacent to Marine via "・", so Marine is recognised as a co-performer.
    const title =
      '【3D】ワールドイズマイン 歌って踊ってみた #博衣こより生誕live2024 【宝鐘マリン・博衣こより】';
    const rosterNames = ['宝鐘マリン', '博衣こより'];
    expect(
      stripPhantomParticipants(title, 'koyori', ['koyori', 'marine'], lookup, rosterNames),
    ).toEqual(['koyori', 'marine']);
  });

  it('still strips an isolated source even when other roster names appear far off', () => {
    // suisei is the source after "/"; ririka is tagged elsewhere, not adjacent.
    const title = '2Dで踊ってみた #一条莉々華 #ビビデバ #星街すいせい #hololive';
    const rosterNames = ['一条莉々華', '星街すいせい'];
    expect(
      stripPhantomParticipants(title, 'ririka', ['ririka', 'suisei'], lookup, rosterNames),
    ).toEqual(['ririka']);
  });

  it('leaves nickname-only credits untouched (under-repair by design)', () => {
    // "マリン"/"すいちゃん" are nicknames; the lookup only has full names, so
    // neither matches and the (likely phantom) collab is kept rather than risk a
    // false repair.
    expect(
      stripPhantomParticipants(
        'マリンとすいちゃんの Chatter Chatter 踊ってみた',
        'pekora',
        ['pekora', 'marine', 'suisei'],
        lookup,
      ),
    ).toEqual(['pekora', 'marine', 'suisei']);
  });

  it('keeps a real duet cover (duet marker present)', () => {
    expect(
      stripPhantomParticipants(
        '晩餐歌 / 常闇トワ × 大神ミオ (cover)',
        'towa',
        ['towa', 'mio'],
        lookup,
      ),
    ).toEqual(['towa', 'mio']);
  });

  it('keeps a unit-named duet cover (member full names absent)', () => {
    // suisei × miko duet; titled with the "miComet" unit tag, so miko's full
    // name never surfaces and she survives.
    expect(
      stripPhantomParticipants('miComet 踊ってみた', 'suisei', ['suisei', 'miko'], lookup),
    ).toEqual(['suisei', 'miko']);
  });

  it('keeps a group cover titled by a group label', () => {
    expect(
      stripPhantomParticipants(
        'ray / covered by ホロライブ0期生',
        'miko',
        ['miko', 'suisei'],
        lookup,
      ),
    ).toEqual(['miko', 'suisei']); // individual names absent → nothing stripped
  });

  it('leaves non-cover titles untouched even when a co-participant is named', () => {
    expect(
      stripPhantomParticipants(
        '【Minecraft】ぺこらと建築コラボ',
        'botan',
        ['botan', 'pekora'],
        lookup,
      ),
    ).toEqual(['botan', 'pekora']);
  });

  it('is a no-op for an already-solo participant list', () => {
    expect(
      stripPhantomParticipants('歌ってみた / 星街すいせい', 'suisei', ['suisei'], lookup),
    ).toEqual(['suisei']);
  });

  it('never mutates the input array', () => {
    const input = ['hajime', 'botan'];
    stripPhantomParticipants('ぼたん先輩の 踊ってみた', 'hajime', input, lookup);
    expect(input).toEqual(['hajime', 'botan']);
  });
});
