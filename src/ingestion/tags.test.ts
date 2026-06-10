import { describe, expect, it } from 'vitest';

import {
  applyNormalization,
  buildAliasMap,
  canonicalizeTag,
  extractBracketTags,
  extractVersionTokens,
  isSafeToMerge,
  normalizeTagKey,
} from './tags';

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
});

describe('buildAliasMap', () => {
  it('folds casing/width variants onto the most frequent spelling', () => {
    const map = buildAliasMap(
      new Map([
        ['Minecraft', 10],
        ['minecraft', 3],
        ['ＭＩＮＥＣＲＡＦＴ', 1],
      ]),
    );
    // "Minecraft" is in the synonym seed, so that is the chosen canonical.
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

  it('lets a recurring bracket spelling win as the canonical', () => {
    const map = buildAliasMap(new Map([['wnf', 4]]), ['WNF']);
    expect(map.get('wnf')?.canonical).toBe('WNF');
    expect(map.get('wnf')?.source).toBe('bracket');
  });

  it('marks identity entries (no remap) with their own spelling', () => {
    const map = buildAliasMap(new Map([['ASMR', 100]]));
    expect(map.get('ASMR')?.canonical).toBe('ASMR');
  });
});

describe('applyNormalization', () => {
  const resolve = (tag: string): string => canonicalizeTag(tag);

  it('rewrites tags through the resolver and de-duplicates by canonical key', () => {
    const out = applyNormalization(
      ['game', 'マイクラ', 'minecraft'],
      'plain title',
      resolve,
      new Set(),
    );
    expect(out).toEqual(['game', 'Minecraft']);
  });

  it('adds a recurring bracket series tag the LLM dropped', () => {
    const out = applyNormalization(
      ['singing_stream'],
      '【WNF】わためぇ Night Fever',
      resolve,
      new Set(['WNF']),
    );
    expect(out).toEqual(['singing_stream', 'WNF']);
  });

  it('does not add a bracket tag that is not a recurring series', () => {
    const out = applyNormalization(['game'], '【一回限りの企画】title', resolve, new Set(['WNF']));
    expect(out).toEqual(['game']);
  });

  it('keeps numbered variants distinct end-to-end', () => {
    const map = buildAliasMap(
      new Map([
        ['ホロ金策サバイバル', 8],
        ['ホロ金策サバイバル2', 1],
      ]),
    );
    const mapped = (tag: string): string => map.get(tag)?.canonical ?? canonicalizeTag(tag);
    expect(applyNormalization(['ホロ金策サバイバル2'], 't', mapped, new Set())).toEqual([
      'ホロ金策サバイバル2',
    ]);
  });
});
