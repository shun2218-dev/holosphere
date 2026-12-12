import { describe, expect, it } from 'vitest';

import { DEFAULT_GEMINI_MODEL } from '@/ingestion/extract';

import {
  hasTitleMusicSignal,
  pickRepairModel,
  planTagRepair,
  type RepairCandidate,
  selectPlannedWrites,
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

  // #189: dance is a category now, so these are RELABELLED rather than deferred.
  it("applies the re-extraction's dance category over the wrong sung one", () => {
    const d = planTagRepair(
      row({
        title: 'Boom ✨ #PR #YouTubeショート',
        tags: ['cover', 'shorts', 'dance', 'Boom'],
        rawTags: ['cover', 'shorts', 'dance', 'Boom'],
      }),
      ['dance', 'shorts', 'Boom'],
    );
    expect(d.action).toBe('apply');
    expect(d.change).toBe('dance-recategorized');
    expect(d.after).toEqual(['dance', 'shorts', 'Boom']);
  });

  it('relabels deterministically when the title declares 踊ってみた but the re-roll forgot', () => {
    const d = planTagRepair(
      row({
        title: '【踊ってみた】会いにKiTE! / iLiFE! #shorts #dance',
        tags: ['cover', 'shorts', '会いにKiTE!'],
        rawTags: ['cover', 'shorts', '会いにKiTE!'],
      }),
      ['other', '会いにKiTE!'],
    );
    expect(d.action).toBe('apply');
    expect(d.change).toBe('dance-deterministic');
    // The row's OWN sub-tag is preserved — the re-roll's is not inherited.
    expect(d.after).toContain('dance');
    expect(d.after).toContain('会いにKiTE!');
    expect(d.after).not.toContain('cover');
  });

  it('leaves a sung-and-danced title (歌って踊ってみた) to the normal category rules', () => {
    // No 踊ってみた-without-歌って declaration → no deterministic relabel; the
    // re-extraction's own verdict decides, exactly as for any other row.
    const d = planTagRepair(
      row({
        title: 'ray 歌って踊ってみた💖',
        tags: ['cover', 'ray'],
        rawTags: ['cover', 'ray'],
      }),
      ['other', 'ray'],
    );
    expect(d.change).toBe('category-removed');
  });

  it('does not relabel a loose ダンス / "Dance Cover" title without the 踊ってみた phrase', () => {
    // The old deferral matched these broadly, which was safe when the outcome was
    // "change nothing". A deterministic WRITE must be high-precision instead.
    const loose = planTagRepair(
      row({
        title: '【推しカメラ】WataMeisterダンス！ #shorts',
        tags: ['original', 'shorts', 'WataMeister'],
        rawTags: ['original', 'shorts', 'WataMeister'],
      }),
      ['shorts', 'WataMeister'],
    );
    expect(loose.change).toBe('category-removed');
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

describe('selectPlannedWrites (replaying an audited plan, #189)', () => {
  const plan = [
    { id: 'a', action: 'apply', after: ['dance', 'ビビデバ'] },
    { id: 'b', action: 'keep', change: 'unchanged' },
    { id: 'c', action: 'apply', after: ['cover', 'フォニイ'] },
  ];

  it('writes exactly the applied rows from the plan', () => {
    const { writes, skipped, excluded } = selectPlannedWrites(plan);
    expect(writes).toEqual([
      { id: 'a', tags: ['dance', 'ビビデバ'] },
      { id: 'c', tags: ['cover', 'フォニイ'] },
    ]);
    expect(skipped).toBe(1);
    expect(excluded).toEqual([]);
  });

  it("drops the operator's vetoed ids and reports them", () => {
    const { writes, excluded } = selectPlannedWrites(plan, { excludeIds: ['a'] });
    expect(writes.map((w) => w.id)).toEqual(['c']);
    expect(excluded).toEqual(['a']);
  });

  it('skips malformed entries rather than writing them', () => {
    // A hand-edited plan must never turn into a bad UPDATE.
    const { writes, skipped } = selectPlannedWrites([
      null,
      'nonsense',
      { id: 'x', action: 'apply' },
      { id: 'y', action: 'apply', after: [] },
      { id: 'z', action: 'apply', after: ['dance', 42] },
      { action: 'apply', after: ['dance'] },
    ]);
    expect(writes).toEqual([]);
    expect(skipped).toBe(6);
  });

  it('copies the tag array so the caller cannot mutate the plan', () => {
    const { writes } = selectPlannedWrites(plan);
    writes[0].tags.push('mutated');
    expect(plan[0].after).toEqual(['dance', 'ビビデバ']);
  });
});

describe('pickRepairModel (#356)', () => {
  it('prefers --model, then the --env file, then the shell', () => {
    expect(pickRepairModel({ cli: 'a', envFile: 'b', shell: 'c' })).toEqual({
      model: 'a',
      source: '--model',
    });
    expect(pickRepairModel({ envFile: 'b', shell: 'c' })).toEqual({
      model: 'b',
      source: 'env file',
    });
    expect(pickRepairModel({ shell: 'c' })).toEqual({ model: 'c', source: 'shell' });
  });

  it('skips blank names, trims, and falls back to the shared default', () => {
    expect(pickRepairModel({ cli: ' ', envFile: '  b  ', shell: 'c' })).toEqual({
      model: 'b',
      source: 'env file',
    });
    expect(pickRepairModel({ envFile: '', shell: '' })).toEqual({
      model: DEFAULT_GEMINI_MODEL,
      source: 'default',
    });
    expect(pickRepairModel({})).toEqual({ model: DEFAULT_GEMINI_MODEL, source: 'default' });
  });
});
