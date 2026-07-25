import { describe, expect, it } from 'vitest';

import {
  hasTitleMusicSignal,
  planTagRepair,
  type RepairCandidate,
  subTagsOf,
  summarizeRepairPlan,
} from './_repair-tags';

const row = (
  overrides: Partial<RepairCandidate> & Pick<RepairCandidate, 'tags'>,
): RepairCandidate => ({
  id: 'vid-1',
  title: 'some title',
  rawTags: [],
  ...overrides,
});

describe('hasTitleMusicSignal', () => {
  it('matches song-release phrases case-insensitively', () => {
    expect(hasTitleMusicSignal('【歌ってみた】フォニイ')).toBe(true);
    expect(hasTitleMusicSignal('New ORIGINAL SONG out now!')).toBe(true);
    expect(hasTitleMusicSignal('Ring my name【Official MV】')).toBe(true);
  });

  it('does not match music-adjacent boilerplate (dance, COVER Corp, bare MV)', () => {
    expect(hasTitleMusicSignal('【踊ってみた】モニタリング')).toBe(false);
    expect(hasTitleMusicSignal('Live from COVER Corp. Studio')).toBe(false);
    expect(hasTitleMusicSignal('新MV公開中！')).toBe(false);
  });
});

describe('subTagsOf', () => {
  it('strips the controlled-vocabulary categories, keeping topical tags', () => {
    expect(subTagsOf(['cover', 'chatting', 'Blackbird'])).toEqual(['Blackbird']);
    expect(subTagsOf(['original'])).toEqual([]);
  });
});

describe('planTagRepair — the #203 conservative policy', () => {
  // The user-reported false positives (issue #203's acceptance rows).
  it('removes the music category from a chat stream misfiled as cover', () => {
    const d = planTagRepair(
      row({
        id: 'q9Uqqc1J-H8',
        title: '【RABBIT #015】 Blackbird Release AFTER PARTY ~! 💄',
        tags: ['cover', 'chatting', 'Blackbird'],
        rawTags: ['cover', 'chatting', 'Blackbird'],
      }),
      ['chatting'],
    );
    expect(d.action).toBe('apply');
    expect(d.change).toBe('category-removed');
    expect(d.after).toEqual(['chatting']);
  });

  it('removes original from a compilation/test stream', () => {
    const d = planTagRepair(
      row({
        id: 'Gya9Gz-OA80',
        title: 'ignore this. just a test stream hehe',
        tags: ['original', 'Break It Down'],
        rawTags: ['original', 'Break It Down'],
      }),
      ['other'],
    );
    expect(d.action).toBe('apply');
    expect(d.change).toBe('category-removed');
  });

  it('recovers a false negative (self-declaring sub-tag, no category)', () => {
    const d = planTagRepair(
      row({ tags: ['other', 'オリジナル曲'], rawTags: ['other', 'オリジナル曲'] }),
      ['original', 'Stellar Stellar'],
    );
    expect(d.action).toBe('apply');
    expect(d.change).toBe('category-added');
    expect(d.after).toEqual(['original', 'Stellar Stellar']);
  });

  it('corrects the cover → original flavor upgrade', () => {
    const d = planTagRepair(
      row({ tags: ['cover', 'Stellar Stellar'], rawTags: ['cover', 'Stellar Stellar'] }),
      ['original', 'Stellar Stellar'],
    );
    expect(d.action).toBe('apply');
    expect(d.change).toBe('category-changed');
  });

  it('keeps an original → cover downgrade for manual review (D8 conservative)', () => {
    // Smoke-run regression: a talent performing her OWN song was re-rolled to
    // cover — the downgrade direction is suspect and must not auto-apply.
    const d = planTagRepair(
      row({ tags: ['original', '3d', 'キミ=♡'], rawTags: ['original', '3d', 'キミ=♡'] }),
      ['cover', '3d', 'キミ＝♡'],
    );
    expect(d.action).toBe('keep');
    expect(d.change).toBe('music-kept-conservative');
  });

  it('adds a sub-tag to a music row that had none', () => {
    const d = planTagRepair(row({ tags: ['cover'], rawTags: ['cover'] }), ['cover', 'フォニイ']);
    expect(d.action).toBe('apply');
    expect(d.change).toBe('sub-tag-gained');
    expect(d.after).toEqual(['cover', 'フォニイ']);
  });

  it('judges "had a sub-tag already" on raw_tags, not the series-appended tags', () => {
    // 手書き was appended by normalize-tags; the LLM never emitted a sub-tag, so
    // a fresh title IS a gain — the appended series tag must not mask it.
    const d = planTagRepair(row({ tags: ['original', '手書き'], rawTags: ['original'] }), [
      'original',
      'さよならを言わなきゃ',
    ]);
    expect(d.action).toBe('apply');
    expect(d.change).toBe('sub-tag-gained');
  });

  // The conservative side: churn protection.
  it('defers dance covers instead of de-categorizing them (#189 scope)', () => {
    // Via the 踊ってみた title phrase…
    const byTitle = planTagRepair(
      row({
        title: '【踊ってみた】会いにKiTE! / iLiFE! #shorts #dance',
        tags: ['cover', 'shorts', '会いにKiTE!'],
        rawTags: ['cover', 'shorts', '会いにKiTE!'],
      }),
      ['other', '会いにKiTE!'],
    );
    expect(byTitle.action).toBe('keep');
    expect(byTitle.change).toBe('dance-deferred');
    // …and via the dance tag alone.
    const byTag = planTagRepair(
      row({
        title: 'Boom ✨ #PR #YouTubeショート',
        tags: ['cover', 'shorts', 'dance', 'Boom'],
        rawTags: ['cover', 'shorts', 'dance', 'Boom'],
      }),
      ['other', 'Boom'],
    );
    expect(byTag.action).toBe('keep');
    expect(byTag.change).toBe('dance-deferred');
    // …and via the broader repair-side title signal (ダンス / English "dance
    // cover") that the display-layer isDance misses.
    const byLooseTitle = planTagRepair(
      row({
        title: '【推しカメラ】WataMeisterダンス！ #shorts',
        tags: ['original', 'shorts', 'WataMeister'],
        rawTags: ['original', 'shorts', 'WataMeister'],
      }),
      ['shorts', 'WataMeister'],
    );
    expect(byLooseTitle.change).toBe('dance-deferred');
    const byEnglish = planTagRepair(
      row({
        title: 'Superstar - Ayumu Imazu Dance Cover #shorts',
        tags: ['cover', 'superstar'],
        rawTags: ['cover', 'superstar'],
      }),
      ['other', 'Superstar'],
    );
    expect(byEnglish.change).toBe('dance-deferred');
  });

  it('still removes the category from a NON-dance misfile with a dance-free title', () => {
    const d = planTagRepair(
      row({
        title: '【RABBIT】 16 ~! 💄',
        tags: ['cover', 'chatting', 'Blackbird'],
        rawTags: ['cover', 'chatting', 'Blackbird'],
      }),
      ['chatting'],
    );
    expect(d.action).toBe('apply');
    expect(d.change).toBe('category-removed');
  });

  it('keeps a music row whose category the re-roll agrees with (sub-tag differs)', () => {
    const d = planTagRepair(
      row({ tags: ['cover', 'オドループ'], rawTags: ['cover', 'オドループ'] }),
      ['cover', 'Odorupu'],
    );
    expect(d.action).toBe('keep');
    expect(d.change).toBe('music-kept-conservative');
  });

  it('keeps a non-music row even when the topical tags differ', () => {
    const d = planTagRepair(row({ tags: ['game', 'Minecraft'], rawTags: ['game', 'Minecraft'] }), [
      'game',
      'マイクラ',
    ]);
    expect(d.action).toBe('keep');
    expect(d.change).toBe('non-music-unchanged');
  });

  it('reports an exact reproduction as unchanged', () => {
    const d = planTagRepair(row({ tags: ['cover', 'フォニイ'], rawTags: ['cover', 'フォニイ'] }), [
      'フォニイ',
      'cover',
    ]);
    expect(d.action).toBe('keep');
    expect(d.change).toBe('unchanged');
  });
});

describe('summarizeRepairPlan', () => {
  it('tallies actions and change classes', () => {
    const decisions = [
      planTagRepair(row({ tags: ['cover', 'chatting'], rawTags: ['cover', 'chatting'] }), [
        'chatting',
      ]),
      planTagRepair(row({ tags: ['game'], rawTags: ['game'] }), ['game']),
    ];
    const summary = summarizeRepairPlan(decisions);
    expect(summary.scanned).toBe(2);
    expect(summary.applied).toBe(1);
    expect(summary.kept).toBe(1);
    expect(summary.byChange['category-removed']).toBe(1);
    expect(summary.byChange['non-music-unchanged']).toBe(1);
  });
});
