import { describe, expect, it } from 'vitest';

import { songKeyFromTag, tagFromSongKey } from '@/domain/song/song-key';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';

import {
  applyNormalization,
  buildAliasMap,
  canonicalizeIngestTag,
  canonicalizeTag,
  canonicalTagForSongKey,
  canonicalTagRedirect,
  extractBracketTags,
  extractVersionTokens,
  isAddableSeries,
  isHashtag,
  isSafeToMerge,
  KNOWN_SERIES,
  normalizeForSearch,
  normalizeTagKey,
  SERIES_HASHTAGS,
  SYNONYM_GROUPS,
  selectSeriesTags,
  synonymKeysOf,
  type TagPolicy,
} from './tags';

/** A realistic policy mirroring what the batch script builds: real categories, a
 *  few blocked names, the hashtag allowlist, and the known-series list. */
const policy: TagPolicy = {
  categories: new Map(STREAM_CATEGORIES.map((c) => [normalizeTagKey(c), c])),
  blockedKeys: new Set(['ホロライブ', 'わため', '獅白ぼたん'].map(normalizeTagKey)),
  allowedHashtags: new Set(SERIES_HASHTAGS.map(normalizeTagKey)),
  knownSeries: KNOWN_SERIES,
};

describe('extractBracketTags', () => {
  it('extracts the exact string inside a 【】 bracket', () => {
    expect(extractBracketTags('【WNF】わためぇ Night Fever')).toEqual(['WNF']);
  });

  it('extracts from half-width ［］ brackets too', () => {
    expect(extractBracketTags('［ホロ金策サバイバル］本格スタート')).toEqual([
      'ホロ金策サバイバル',
    ]);
  });

  it('extracts multiple brackets in first-seen order, de-duplicating', () => {
    expect(extractBracketTags('【歌枠】【WNF】【歌枠】お歌の時間')).toEqual(['歌枠', 'WNF']);
  });

  it('trims inner whitespace and drops empty brackets', () => {
    expect(extractBracketTags('【  WNF  】【】title')).toEqual(['WNF']);
  });

  it('returns an empty array when there are no brackets', () => {
    expect(extractBracketTags('just a plain title')).toEqual([]);
  });
});

describe('extractVersionTokens', () => {
  it('captures Arabic numbers', () => {
    expect(extractVersionTokens('Splatoon 3')).toEqual(['3']);
  });

  it('normalises full-width digits via NFKC', () => {
    expect(extractVersionTokens('サバイバル２')).toEqual(['2']);
  });

  it('captures standalone Roman numerals but not look-alike words', () => {
    expect(extractVersionTokens('Final Fantasy VII')).toEqual(['VII']);
    expect(extractVersionTokens('VIVID world')).toEqual([]);
  });

  it('strips leading zeros so 07 and 7 compare equal', () => {
    expect(extractVersionTokens('Chapter 07')).toEqual(['7']);
  });

  it('returns nothing for a plain name', () => {
    expect(extractVersionTokens('マインクラフト')).toEqual([]);
  });
});

describe('isSafeToMerge', () => {
  it('refuses to merge a base name with its numbered sequel (the core guard)', () => {
    expect(isSafeToMerge('ホロ金策サバイバル', 'ホロ金策サバイバル2')).toBe(false);
  });

  it('refuses to merge two different numbers', () => {
    expect(isSafeToMerge('Splatoon 2', 'Splatoon 3')).toBe(false);
  });

  it('refuses to merge two different years', () => {
    expect(isSafeToMerge('WNF 2024', 'WNF 2025')).toBe(false);
  });

  it('refuses to merge two different Roman numerals', () => {
    expect(isSafeToMerge('Dragon Quest XI', 'Dragon Quest XII')).toBe(false);
  });

  it('allows merging when neither side carries a version token', () => {
    expect(isSafeToMerge('マインクラフト', 'マイクラ')).toBe(true);
  });

  it('allows merging when the version tokens match', () => {
    expect(isSafeToMerge('Splatoon 3', 'スプラ3')).toBe(true);
  });
});

describe('normalizeTagKey', () => {
  it('folds case, width, and whitespace into one key', () => {
    expect(normalizeTagKey('ＷＮＦ')).toBe('wnf');
    expect(normalizeTagKey('WNF')).toBe('wnf');
    expect(normalizeTagKey('Dragon Quest')).toBe('dragonquest');
    expect(normalizeTagKey('DragonQuest')).toBe('dragonquest');
  });

  it('keeps digits so numbered variants stay distinct keys', () => {
    expect(normalizeTagKey('サバイバル')).not.toBe(normalizeTagKey('サバイバル2'));
  });
});

describe('canonicalizeTag', () => {
  it('maps known cross-script variants to one canonical spelling', () => {
    // The task example: マインクラフト and マイクラ must unify.
    expect(canonicalizeTag('マインクラフト')).toBe(canonicalizeTag('マイクラ'));
    expect(canonicalizeTag('マイクラ')).toBe('Minecraft');
    expect(canonicalizeTag('MineCraft')).toBe('Minecraft');
  });

  it('leaves an unknown tag untouched (NFKC-trimmed)', () => {
    expect(canonicalizeTag('  ホロ金策サバイバル ')).toBe('ホロ金策サバイバル');
  });

  it('unifies the Mario Kart 8 Deluxe spelling variants', () => {
    for (const v of [
      'マリオカート8DX',
      'マリカ8DX',
      'Mario Kart 8DX',
      'マリオカート8 デラックス',
      'MK8DX',
    ]) {
      expect(canonicalizeTag(v)).toBe('Mario Kart 8 Deluxe');
    }
  });

  it('unifies the abbreviated ギリわる to its full series name', () => {
    expect(canonicalizeTag('ギリわる')).toBe('ギリギリわるくないわため');
  });

  it('folds the newly seeded game/topic variants to one canonical each', () => {
    // alias → canonical, mirroring the SYNONYM_GROUPS additions. Each canonical
    // must also be a fixed point (it resolves to itself).
    const cases: [string, string][] = [
      ['モンスターハンター:ワールド', 'Monster Hunter: World'],
      ['モンスターハンターライズ', 'Monster Hunter Rise'],
      ['スプラトゥーン3', 'Splatoon 3'],
      ['スト6', 'Street Fighter 6'],
      ['ストリートファイター6', 'Street Fighter 6'],
      ['ポケモンSV', 'Pokémon Scarlet and Violet'],
      ['ドラゴンクエスト11S', 'Dragon Quest XI S'],
      ['リングフィットアドベンチャー', 'Ring Fit Adventure'],
      ['踊ってみた', 'dance'],
      ['エレクトーン', 'Electone'],
      ['クッキング', 'Cooking'],
      ['料理', 'Cooking'],
      ['テトリス99', 'Tetris 99'],
      ['Corpse Party (2021)', 'Corpse Party'],
    ];
    for (const [alias, canonical] of cases) {
      expect(canonicalizeTag(alias)).toBe(canonical);
      expect(canonicalizeTag(canonical)).toBe(canonical);
    }
  });

  it('folds the #383 variants, including width and spacing drift', () => {
    expect(canonicalizeTag('テトリス９９')).toBe('Tetris 99');
    expect(canonicalizeTag('Tetris99')).toBe('Tetris 99');
    expect(canonicalizeTag('TETRIS 99')).toBe('Tetris 99');
    expect(canonicalizeTag('corpse party（2021）')).toBe('Corpse Party');
  });

  it('has no general "drop a trailing (YYYY)" rule — that would merge different games', () => {
    // Different games that share a name and differ only by the year (#383 test plan).
    expect(canonicalizeTag('Prey (2006)')).toBe('Prey (2006)');
    expect(canonicalizeTag('Prey (2017)')).toBe('Prey (2017)');
    expect(canonicalizeTag('DOOM (1993)')).toBe('DOOM (1993)');
    // Only the curated year is folded; another year or a sequel stays apart.
    expect(canonicalizeTag('Corpse Party (2008)')).toBe('Corpse Party (2008)');
    expect(canonicalizeTag('Corpse Party 2')).toBe('Corpse Party 2');
    expect(canonicalizeTag('Tetris Effect')).toBe('Tetris Effect');
    expect(canonicalizeTag('テトリス')).toBe('テトリス');
  });

  it('reads ARK and ARK: Survival Evolved as one game, but not another release (#707)', () => {
    for (const spelling of ['ARK', 'ark', 'ARK Survival Evolved', 'ARK: Survival Evolved']) {
      expect(canonicalizeTag(spelling)).toBe('ARK: Survival Evolved');
    }
    expect(canonicalTagRedirect('ARK')).toBe('ARK: Survival Evolved');
    expect(canonicalizeTag('ARK: Survival Ascended')).toBe('ARK: Survival Ascended');
    // Stored as the model wrote it: `ARK` is too short to rewrite at ingest.
    expect(canonicalizeIngestTag('ARK')).toBe('ARK');
  });

  it('at ingest folds only the #383 game aliases and leaves every other tag as given', () => {
    expect(canonicalizeIngestTag('テトリス99')).toBe('Tetris 99');
    expect(canonicalizeIngestTag('テトリス９９')).toBe('Tetris 99');
    expect(canonicalizeIngestTag('Corpse Party (2021)')).toBe('Corpse Party');
    // Read-only synonyms are not applied at ingest: categories, music, short generic words.
    for (const tag of ['踊ってみた', 'MC', 'mc', 'Idol', 'IDOL', 'apex', 'マイクラ', '料理']) {
      expect(canonicalizeIngestTag(tag)).toBe(tag);
    }
    // Nothing else is normalised either (no NFKC, no trim, no re-casing of the canonical).
    expect(canonicalizeIngestTag(' Ｔｅｔｒｉｓ Effect ')).toBe(' Ｔｅｔｒｉｓ Effect ');
    expect(canonicalizeIngestTag('TETRIS 99')).toBe('TETRIS 99');
  });

  it('never folds onto a category at ingest', () => {
    const categories = new Set(STREAM_CATEGORIES.map(normalizeTagKey));
    for (const group of SYNONYM_GROUPS.filter((g) => g.foldOnIngest)) {
      expect(categories.has(normalizeTagKey(group.canonical))).toBe(false);
    }
  });

  it('names the canonical spelling only for another spelling of a known tag', () => {
    expect(canonicalTagRedirect('テトリス99')).toBe('Tetris 99');
    expect(canonicalTagRedirect('tetris 99')).toBe('Tetris 99');
    expect(canonicalTagRedirect('Tetris 99')).toBeNull();
    expect(canonicalTagRedirect('Tetris Effect')).toBeNull();
    expect(canonicalTagRedirect('Ｔｅｔｒｉｓ Effect')).toBeNull();
    expect(canonicalTagRedirect('minecraft')).toBe('Minecraft');
  });

  it('never redirects a canonical spelling, so no tag URL can loop', () => {
    for (const group of SYNONYM_GROUPS) {
      expect(canonicalTagRedirect(group.canonical)).toBeNull();
      for (const alias of group.aliases) {
        const target = canonicalTagRedirect(alias);
        if (target !== null) expect(canonicalTagRedirect(target)).toBeNull();
      }
    }
  });

  it('lists every spelling of a synonym cluster, and nothing for a tag in none', () => {
    const tetris = synonymKeysOf('テトリス99');
    expect([...tetris].sort()).toEqual(['tetris99', 'テトリス99'].sort());
    expect(synonymKeysOf('Tetris 99')).toBe(tetris);
    expect(synonymKeysOf('Tetris Effect').size).toBe(0);
    expect(synonymKeysOf('').size).toBe(0);
  });

  it('folds song-title aliases — romanizations, kana drift, and lyric mis-titles (#200)', () => {
    const cases: [string, string][] = [
      ['Odorupu', 'オドループ'],
      ['Oddloop', 'オドループ'],
      // The hook lyric the model used as a title (user-reported split).
      ['踊ってない夜を知らない', 'オドループ'],
      ['フォニィ', 'フォニイ'],
      ['Phony', 'フォニイ'],
      ['Bibideba', 'ビビデバ'],
      ['Kyoufuu All Back', '強風オールバック'],
      ['IDOL', 'アイドル'],
      ['Kyu-kurarin', 'きゅうくらりん'],
    ];
    for (const [alias, canonical] of cases) {
      expect(canonicalizeTag(alias)).toBe(canonical);
      expect(canonicalizeTag(canonical)).toBe(canonical);
      // No song cluster carries version tokens, so the merge guard never vetoes.
      expect(isSafeToMerge(alias, canonical)).toBe(true);
    }
  });

  it('resolves alias song-hub URL segments to the canonical key (#200)', () => {
    // Mirrors the hub page's composition: decode the URL segment, canonicalize,
    // re-key. Old links shared under an alias spelling land on the canonical hub.
    const resolve = (segment: string): string | null => {
      const requested = tagFromSongKey(segment);
      return requested === null ? null : songKeyFromTag(canonicalTagForSongKey(requested));
    };
    expect(resolve(encodeURIComponent('踊ってない夜を知らない'))).toBe('オドループ');
    expect(resolve('odorupu')).toBe('オドループ');
    expect(resolve('phony')).toBe('フォニイ');
    // Multi-word alias: the segment is already space→hyphen folded, which the
    // tag-space lookup can't match — the key-space lookup must.
    expect(resolve('kyoufuu-all-back')).toBe('強風オールバック');
    // Non-alias keys are fixed points — no redirect loop.
    expect(resolve(encodeURIComponent('オドループ'))).toBe('オドループ');
    expect(resolve('stellar-stellar')).toBe('stellar-stellar');
  });

  it('keeps the abbreviated モンハンワールド unmapped (distinct from the full katakana)', () => {
    // Only `モンスターハンター:ワールド` is seeded; the abbreviation stays an
    // exact-match JP chip, preserving the existing applyNormalization behaviour.
    expect(canonicalizeTag('モンハンワールド')).toBe('モンハンワールド');
  });

  it('keeps genuinely different Mario Kart titles apart (anti-over-merge)', () => {
    // Different games — must NOT collapse into Mario Kart 8 Deluxe.
    for (const other of [
      'Mario Kart World',
      'マリオカートワールド',
      'Mario Kart 64',
      'Mario Kart 8',
    ]) {
      expect(canonicalizeTag(other)).toBe(other);
      expect(isSafeToMerge('Mario Kart 8 Deluxe', other)).toBe(other === 'Mario Kart 8');
    }
    // Unrelated lookalikes near ギリわる stay separate.
    expect(canonicalizeTag('ギリわるTV')).toBe('ギリわるTV');
    expect(canonicalizeTag('ギリギリダンス')).toBe('ギリギリダンス');
  });
});

describe('buildAliasMap', () => {
  it('folds casing/width variants onto the seeded canonical spelling', () => {
    const map = buildAliasMap(
      new Map([
        ['Minecraft', 10],
        ['minecraft', 3],
        ['ＭＩＮＥＣＲＡＦＴ', 1],
      ]),
    );
    expect(map.get('minecraft')?.canonical).toBe('Minecraft');
    expect(map.get('ＭＩＮＥＣＲＡＦＴ')?.canonical).toBe('Minecraft');
  });

  it('merges a non-seeded family onto its most frequent spelling', () => {
    const map = buildAliasMap(
      new Map([
        ['ぷよぷよeスポーツ', 2],
        ['ぷよぷよＥスポーツ', 5],
      ]),
    );
    expect(map.get('ぷよぷよeスポーツ')?.canonical).toBe('ぷよぷよＥスポーツ');
    expect(map.get('ぷよぷよeスポーツ')?.source).toBe('merge');
  });

  it('NEVER merges a base name with its numbered sequel', () => {
    const map = buildAliasMap(
      new Map([
        ['ホロ金策サバイバル', 8],
        ['ホロ金策サバイバル2', 1],
      ]),
    );
    expect(map.get('ホロ金策サバイバル')?.canonical).toBe('ホロ金策サバイバル');
    expect(map.get('ホロ金策サバイバル2')?.canonical).toBe('ホロ金策サバイバル2');
  });

  it('protects controlled categories: folds stray casing, never merges into a sub-tag', () => {
    const map = buildAliasMap(
      new Map([
        ['CHATTING', 5],
        ['chatting', 3],
        ['3D', 2],
        ['game', 10],
      ]),
      policy,
    );
    // Stray casing folds back to the official category spelling…
    expect(map.get('CHATTING')).toEqual({ canonical: 'chatting', source: 'category' });
    expect(map.get('3D')).toEqual({ canonical: '3d', source: 'category' });
    // …and an already-official category is untouched.
    expect(map.get('game')).toEqual({ canonical: 'game', source: 'category' });
  });

  it('marks identity entries (no remap) with their own spelling', () => {
    const map = buildAliasMap(new Map([['Backpack Battles', 100]]));
    expect(map.get('Backpack Battles')?.canonical).toBe('Backpack Battles');
  });
});

describe('isAddableSeries', () => {
  it('accepts a clean recurring series name', () => {
    expect(isAddableSeries('WNF', policy)).toBe(true);
  });

  it('rejects a controlled category', () => {
    expect(isAddableSeries('chatting', policy)).toBe(false);
  });

  it('rejects host attributions (slash) and hololive/VTuber markers', () => {
    expect(isAddableSeries('獅白ぼたん/ホロライブ', policy)).toBe(false);
    expect(isAddableSeries('ホロライブ', policy)).toBe(false);
  });

  it('rejects an off-list hashtag but keeps an allowlisted series hashtag', () => {
    expect(isAddableSeries('#雑談', policy)).toBe(false);
    expect(isAddableSeries('#生スバル', policy)).toBe(false);
    expect(isAddableSeries('#今日のわため', policy)).toBe(true); // on SERIES_HASHTAGS
    expect(isAddableSeries('＃今日のわため', policy)).toBe(true); // full-width ＃ folds to #
  });

  it('rejects empty or over-long fragments', () => {
    expect(isAddableSeries('   ', policy)).toBe(false);
    expect(isAddableSeries('a'.repeat(40), policy)).toBe(false);
  });
});

describe('isHashtag', () => {
  it('detects half-width and full-width hashtags', () => {
    expect(isHashtag('#今日のわため')).toBe(true);
    expect(isHashtag('＃ホロハロウィン')).toBe(true);
    expect(isHashtag('  #spaced')).toBe(true);
    expect(isHashtag('Minecraft')).toBe(false);
  });
});

describe('selectSeriesTags', () => {
  it('keeps recurring noise-free series + allowlisted hashtags, drops the rest', () => {
    const stats = new Map([
      ['wnf', { display: 'WNF', count: 10 }],
      ['chatting', { display: 'CHATTING', count: 50 }], // category → dropped
      ['獅白ぼたん/ホロライブ', { display: '獅白ぼたん/ホロライブ', count: 30 }], // host → dropped
      ['#生スバル', { display: '#生スバル', count: 40 }], // off-list hashtag → dropped
      ['#今日のわため', { display: '#今日のわため', count: 99 }], // allowlisted → kept
      ['rare', { display: 'Rare Event', count: 2 }], // below threshold → dropped
    ]);
    expect(selectSeriesTags(stats, 5, policy)).toEqual(new Set(['WNF', '#今日のわため']));
  });
});

describe('applyNormalization', () => {
  it('rewrites tags through the resolver and de-duplicates by canonical key', () => {
    const out = applyNormalization(
      ['マイクラ', 'minecraft'],
      'plain title',
      canonicalizeTag,
      new Set(),
      policy,
    );
    expect(out).toEqual(['Minecraft']);
  });

  it('protects category tags, folding stray casing to the official spelling', () => {
    const out = applyNormalization(
      ['CHATTING', 'マイクラ'],
      'plain title',
      canonicalizeTag,
      new Set(),
      policy,
    );
    expect(out).toEqual(['chatting', 'Minecraft']);
  });

  it('adds a recurring bracket series tag the LLM dropped', () => {
    const out = applyNormalization(
      ['singing_stream'],
      '【WNF】weekly stream',
      canonicalizeTag,
      new Set(['WNF']),
      policy,
    );
    expect(out).toEqual(['singing_stream', 'WNF']);
  });

  it('never adds a host-attribution bracket, even when present in the title', () => {
    const out = applyNormalization(
      ['game'],
      '【game】【獅白ぼたん/ホロライブ】title',
      canonicalizeTag,
      new Set(['WNF']),
      policy,
    );
    expect(out).toEqual(['game']);
  });

  it('drops off-list hashtags from any source but keeps allowlisted ones', () => {
    // A raw `#` tag is dropped; an allowlisted series hashtag survives.
    const out = applyNormalization(
      ['game', '#雑談', '#今日のわため'],
      'plain title',
      canonicalizeTag,
      new Set(),
      policy,
    );
    expect(out).toEqual(['game', '#今日のわため']);
  });

  it('keeps EN and JP names for the same title distinct (exact-match filtering)', () => {
    // The bracket adds the JP common name *alongside* the existing EN tag — both kept.
    const out = applyNormalization(
      ['game', 'Monster Hunter: World Iceborne'],
      '【モンハンワールド】配信',
      canonicalizeTag,
      new Set(['モンハンワールド']),
      policy,
    );
    expect(out).toEqual(['game', 'Monster Hunter: World Iceborne', 'モンハンワールド']);
  });

  it('keeps numbered variants distinct end-to-end', () => {
    const map = buildAliasMap(
      new Map([
        ['ホロ金策サバイバル', 8],
        ['ホロ金策サバイバル2', 1],
      ]),
      policy,
    );
    const mapped = (tag: string): string => map.get(tag)?.canonical ?? canonicalizeTag(tag);
    expect(applyNormalization(['ホロ金策サバイバル2'], 't', mapped, new Set(), policy)).toEqual([
      'ホロ金策サバイバル2',
    ]);
  });

  it('adds a KNOWN_SERIES tag the brackets miss (わためぇ Night Fever under 【歌枠】)', () => {
    const out = applyNormalization(
      ['singing_stream'],
      '【歌枠】第２０回！わためぇ Night Fever!! 【角巻わため/ホロライブ４期生】',
      canonicalizeTag,
      new Set(),
      policy,
    );
    expect(out).toEqual(['singing_stream', 'わためぇ Night Fever!!']);
  });

  it('does not duplicate a KNOWN_SERIES tag the stream already carries', () => {
    const out = applyNormalization(
      ['singing_stream', 'わためぇ Night Fever!!'],
      '【歌枠】第２２回！わためぇ Night Fever!!【角巻わため/ホロライブ４期生】',
      canonicalizeTag,
      new Set(),
      policy,
    );
    expect(out).toEqual(['singing_stream', 'わためぇ Night Fever!!']);
  });

  it('does not tag a short that merely mentions the series phrase', () => {
    const out = applyNormalization(
      ['shorts'],
      'わためぇ Night Fever 切り抜き #shorts',
      canonicalizeTag,
      new Set(),
      policy,
    );
    expect(out).toEqual(['shorts']);
  });
});

describe('normalizeForSearch', () => {
  it('folds case/width/whitespace so a series phrase matches inside a long title', () => {
    const title = normalizeForSearch('【歌枠】第１６回！わためぇ Night Fever!! 【角巻わため】');
    expect(title).toContain(normalizeForSearch('わためぇ Night Fever'));
  });
});
