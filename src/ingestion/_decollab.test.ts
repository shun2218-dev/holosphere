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

  it('strips every credited source artist whose full name appears', () => {
    expect(
      stripPhantomParticipants(
        '宝鐘マリン・星街すいせいの曲を歌ってみた',
        'pekora',
        ['pekora', 'marine', 'suisei'],
        lookup,
      ),
    ).toEqual(['pekora']);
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
