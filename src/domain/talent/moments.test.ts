import { describe, expect, it } from 'vitest';

import type { ReplayChapterView, TalentMilestone } from '@/db/mappers';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import {
  buildTalentMoments,
  type MomentSources,
  type MomentVideo,
  momentKindOf,
  momentVideoIds,
} from './moments';

const chapter = (over: Partial<ReplayChapterView> = {}): ReplayChapterView => ({
  startedAt: '2026-10-14T00:00:00.000Z',
  endedAt: '2026-10-15T00:00:00.000Z',
  videoId: 'song1',
  title: 'Chapter title',
  commentsPerDay: 4034,
  baselineCommentsPerDay: 1.4,
  spikeRatio: 2800,
  ...over,
});

const milestone = (over: Partial<TalentMilestone> = {}): TalentMilestone => ({
  kind: 'most_viewed_stream',
  label: 'Most-viewed stream',
  streamId: 'bibi',
  value: 190_000_000,
  achievedAt: '2024-03-22T09:00:00.000Z',
  computedAt: '2026-12-01T00:00:00.000Z',
  ...over,
});

const video = (over: Partial<MomentVideo> = {}): MomentVideo => ({
  id: 'song1',
  title: '餞の鳥 / ときのそら × 星街すいせい(Cover)',
  startedAt: '2026-10-10T12:00:00.000Z',
  durationMin: 4,
  tags: ['cover'],
  ...over,
});

const sources = (over: Partial<MomentSources> = {}): MomentSources => ({
  chapters: [],
  milestones: [],
  topVideo: null,
  videos: [],
  ...over,
});

describe('buildTalentMoments', () => {
  it('returns nothing when there is nothing', () => {
    expect(buildTalentMoments(sources(), ja.talentMoments, 'ja')).toEqual([]);
  });

  it('builds only records when there are no spikes', () => {
    const moments = buildTalentMoments(
      sources({
        milestones: [
          milestone(),
          milestone({
            kind: 'nth_game_stream',
            label: '100th Minecraft stream',
            streamId: 'mc100',
            value: 100,
            achievedAt: '2023-05-01T00:00:00.000Z',
          }),
        ],
        videos: [
          video({ id: 'bibi', title: 'ビビデバ / 星街すいせい(official)', tags: ['original'] }),
        ],
      }),
      ja.talentMoments,
      'ja',
    );
    expect(moments.map((m) => m.kind)).toEqual(['record', 'record']);
    expect(moments[0]).toMatchObject({
      key: 'record:most_viewed_stream',
      title: 'ビビデバ / 星街すいせい(official)',
      value: '1.9億回',
      note: '（いちばん見られた）',
      videoId: 'bibi',
    });
    // No row for the 100th stream: the record still reads in Japanese.
    expect(moments[1]).toMatchObject({
      key: 'record:nth_game_stream',
      title: 'Minecraftの100回目の配信',
      value: 'Minecraftの100回目の配信',
    });
  });

  it('formats a spike and the like-rate record', () => {
    const moments = buildTalentMoments(
      sources({
        chapters: [chapter()],
        topVideo: { videoId: 'live', title: 'Backstage', warmth: 0.1337, conversation: 0.01 },
        videos: [
          video(),
          video({
            id: 'live',
            title: 'Backstage digest',
            tags: ['3d'],
            startedAt: '2025-01-01T00:00:00.000Z',
            durationMin: 30,
          }),
        ],
      }),
      ja.talentMoments,
      'ja',
    );
    expect(moments[0]).toMatchObject({
      key: 'spike:song1',
      kind: 'music',
      date: '2026-10-14T00:00:00.000Z',
      value: '1日4,034コメント',
      note: '（ふだんは2以下）',
    });
    expect(moments[1]).toMatchObject({
      key: 'record:engagement',
      kind: 'record',
      title: 'Backstage digest',
      value: '高評価とコメントの割合14.37%',
      note: '（いちばん高い）',
    });
  });

  it('writes English with the English labels', () => {
    const [m] = buildTalentMoments(
      sources({ chapters: [chapter({ baselineCommentsPerDay: 0 })] }),
      en.talentMoments,
      'en',
    );
    expect(m.value).toBe('4,034 comments a day');
    // A zero baseline still reads as "1 or fewer", never "0 or fewer".
    expect(m.note).toBe('(usually 1 or fewer)');
  });

  it.each([
    [1.01, '2', '2'],
    [9_999, '9,999', '9,999'],
    [9_999.5, '1万', '10K'],
    [11_999, '1.2万', '12K'],
    [12_000, '1.2万', '12K'],
    [12_000.5, '1.3万', '12.1K'],
    [12_001, '1.3万', '12.1K'],
    [12_345, '1.3万', '12.4K'],
    [999_999, '100万', '1M'],
  ])('rounds the usual pace up, so "%f or fewer" is true (#546)', (baseline, japanese, english) => {
    const noteIn = (dict: typeof ja, locale: 'ja' | 'en') =>
      buildTalentMoments(
        sources({ chapters: [chapter({ baselineCommentsPerDay: baseline })] }),
        dict.talentMoments,
        locale,
      )[0].note;
    expect(noteIn(ja, 'ja')).toBe(`（ふだんは${japanese}以下）`);
    expect(noteIn(en, 'en')).toBe(`(usually ${english} or fewer)`);
  });

  it('cuts the spike itself off, like every other count (#546)', () => {
    const [m] = buildTalentMoments(
      sources({ chapters: [chapter({ commentsPerDay: 129_999, baselineCommentsPerDay: 12_345 })] }),
      ja.talentMoments,
      'ja',
    );
    expect(m.value).toBe('1日12.9万コメント');
  });

  it('keeps one spike per video, the strongest', () => {
    const moments = buildTalentMoments(
      sources({
        chapters: [
          chapter({ startedAt: '2026-10-14T00:00:00.000Z', commentsPerDay: 4034 }),
          chapter({ startedAt: '2026-11-01T00:00:00.000Z', commentsPerDay: 900 }),
        ],
        milestones: [milestone({ streamId: 'song1' })],
        videos: [video()],
      }),
      ja.talentMoments,
      'ja',
    );
    const spikes = moments.filter((m) => m.key.startsWith('spike:'));
    expect(spikes).toHaveLength(1);
    expect(spikes[0].date).toBe('2026-10-14T00:00:00.000Z');
    // A record about the same video is a different fact, so it stays.
    expect(moments.map((m) => m.key)).toContain('record:most_viewed_stream');
  });

  it('orders newest first, undated last, whatever the input order', () => {
    const input = sources({
      chapters: [
        chapter({ videoId: 'a', startedAt: '2025-01-01T00:00:00.000Z' }),
        chapter({ videoId: 'b', startedAt: '2026-08-03T00:00:00.000Z' }),
      ],
      milestones: [milestone({ streamId: 'c', achievedAt: '2024-03-22T00:00:00.000Z' })],
      // No video row for the like-rate record, so it has no date.
      topVideo: { videoId: 'gone', title: 'Gone', warmth: 0.1, conversation: 0 },
    });
    const keys = buildTalentMoments(input, ja.talentMoments, 'ja').map((m) => m.key);
    expect(keys).toEqual(['spike:b', 'spike:a', 'record:most_viewed_stream', 'record:engagement']);
    const reversed = { ...input, chapters: [...input.chapters].reverse() };
    expect(buildTalentMoments(reversed, ja.talentMoments, 'ja').map((m) => m.key)).toEqual(keys);
  });

  it('keeps a record with a missing date and a missing video', () => {
    const [m] = buildTalentMoments(
      sources({ milestones: [milestone({ streamId: null, achievedAt: null, value: null })] }),
      ja.talentMoments,
      'ja',
    );
    expect(m).toMatchObject({
      date: null,
      videoId: null,
      title: 'いちばん見られた動画',
      value: '—',
    });
  });

  it('falls back to the chapter title, with no kind, when the video row is missing (#395)', () => {
    const [m] = buildTalentMoments(sources({ chapters: [chapter()] }), ja.talentMoments, 'ja');
    expect(m).toMatchObject({ kind: null, title: 'Chapter title' });
  });

  it('writes counts like the rest of the page', () => {
    const [m] = buildTalentMoments(
      sources({ milestones: [milestone({ value: 49_770_000 })] }),
      ja.talentMoments,
      'ja',
    );
    expect(m.value).toBe('4,977万回');
  });

  it('leaves out a record it can only write in English', () => {
    const moments = buildTalentMoments(
      sources({
        milestones: [
          milestone({ kind: 'longest_stream', label: 'Longest stream', value: 600 }),
          milestone({ kind: 'nth_game_stream', label: 'A game milestone', value: 100 }),
        ],
      }),
      ja.talentMoments,
      'ja',
    );
    expect(moments).toEqual([]);
  });
});

describe('momentKindOf', () => {
  it('classes songs as MV・歌 and the rest as 配信', () => {
    expect(momentKindOf(video({ tags: ['original'] }))).toBe('music');
    expect(momentKindOf(video({ tags: ['dance'] }))).toBe('music');
    expect(momentKindOf(video({ tags: ['game'] }))).toBe('stream');
  });

  it('gives no kind to a video we have no row for, rather than guessing 配信 (#395)', () => {
    expect(momentKindOf(undefined)).toBeNull();
  });

  it('classes a short cover tagged singing_stream as MV・歌 (#624)', () => {
    expect(momentKindOf(video({ tags: ['cover', 'singing_stream'], durationMin: 4 }))).toBe(
      'music',
    );
  });

  it('classes a karaoke live as 配信 even with a cover tag', () => {
    expect(momentKindOf(video({ tags: ['cover', 'singing_stream'], durationMin: 120 }))).toBe(
      'stream',
    );
  });
});

describe('momentVideoIds', () => {
  it('lists each named video once, sorted', () => {
    expect(
      momentVideoIds({
        chapters: [chapter({ videoId: 'b' }), chapter({ videoId: 'b' })],
        milestones: [milestone({ streamId: 'a' }), milestone({ streamId: null })],
        topVideo: { videoId: 'c', title: '', warmth: 0, conversation: 0 },
      }),
    ).toEqual(['a', 'b', 'c']);
  });
});
