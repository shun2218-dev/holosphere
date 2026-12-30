import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import type { BranchMember } from '../branch/branch-view';
import { pickSongHero } from '../song/song-hero';
import type { TalentDirection } from '../talent/direction';
import type { PairSummary } from '../talent/talent-pair';
import type { MusicVideo } from '../video/music';
import { buildBranchSummary } from './branch-summary';
import { buildHomeSummary } from './home-summary';
import { buildPairSummary } from './pair-summary';
import { buildSongSummary } from './song-summary';
import { joinSummaries, summaryOf, summaryText } from './summary';
import { buildTalentMusicSummary } from './talent-music-summary';
import { buildTalentSummary, type TalentSummaryInput, topKinds } from './talent-summary';

const number = (locale: string) => (value: number) => new Intl.NumberFormat(locale).format(value);

describe('summaryOf', () => {
  it('keeps values and bracketed runs whole, and the text between them plain', () => {
    expect(
      summaryOf('{name}と[{count}回]出ています。', { name: '星街すいせい', count: '12' }),
    ).toEqual([
      { text: '星街すいせい', nowrap: true },
      { text: 'と' },
      { text: '12回', nowrap: true },
      { text: '出ています。' },
    ]);
  });

  it('carries links, lets a long value wrap, and treats a space as a place to break', () => {
    expect(
      summaryOf('{song} by {branch}{gap}.', {
        song: { text: 'A very long title', wrap: true },
        branch: { text: 'hololive EN', href: '/en/branches/en', testId: 'link' },
        gap: ' ',
      }),
    ).toEqual([
      { text: 'A very long title by ', nowrap: false },
      { text: 'hololive EN', nowrap: true, href: '/en/branches/en', testId: 'link' },
      { text: ' .', nowrap: false },
    ]);
  });

  it('leaves out unknown and empty values', () => {
    expect(summaryText(summaryOf('a{missing}b{empty}c', { empty: '' }))).toBe('abc');
  });

  it('joins sentences with a space in English only', () => {
    const one = summaryOf('One.', {});
    const two = summaryOf('Two.', {});
    expect(summaryText(joinSummaries('en', one, null, two))).toBe('One. Two.');
    expect(summaryText(joinSummaries('ja', one, [], two))).toBe('One.Two.');
  });
});

const DIRECTION: TalentDirection = {
  years: [2025, 2026],
  latestAt: '2026-12-03T00:00:00Z',
  rows: [
    { group: 'music', shares: [30, 34], max: 34 },
    { group: 'game', shares: [50, 42.64], max: 50 },
    { group: 'chatting', shares: [10, 13], max: 13 },
    // Never named, however large.
    { group: 'shorts', shares: [5, 60], max: 60 },
  ],
  highest: null,
};

const talent = (more: Partial<TalentSummaryInput> = {}): TalentSummaryInput => ({
  name: 'エリザベス・ローズ・ブラッドフレイム',
  branch: { label: 'hololive EN', href: '/ja/branches/en' },
  units: [{ label: 'Justice', href: '/ja/talents?group=en_justice' }],
  debut: '2024年6月22日',
  debutYear: 2024,
  direction: DIRECTION,
  partner: { name: 'ジジ・ムリン', sessions: 147 },
  ...more,
});

describe('buildTalentSummary', () => {
  const text = (input: TalentSummaryInput, locale: 'ja' | 'en' = 'ja') =>
    summaryText(buildTalentSummary(input, (locale === 'ja' ? ja : en).summary.talent, locale));

  it('says who they are, their two main kinds and their partner (HU-talent)', () => {
    expect(text(talent())).toBe(
      'エリザベス・ローズ・ブラッドフレイムは、hololive EN の Justice のタレントで、2024年6月22日にデビューしました。2026年の動画はゲーム（42.6%）と歌と踊り（34.0%）が多く、よく一緒に配信してきたのはジジ・ムリン（147回）です。',
    );
  });

  it('starts the second sentence on a new line, and only then (#540)', () => {
    const breaks = (more: Partial<TalentSummaryInput>, locale: 'ja' | 'en' = 'ja') =>
      buildTalentSummary(talent(more), (locale === 'ja' ? ja : en).summary.talent, locale).flatMap(
        (part, index, parts) =>
          part.lineBreak
            ? [[summaryText(parts.slice(0, index)).slice(-1), part.text, parts[index + 1]?.text]]
            : [],
      );
    expect(breaks({})).toEqual([['。', '', '2026年']]);
    expect(breaks({ direction: null })).toHaveLength(1);
    expect(breaks({ partner: null })).toHaveLength(1);
    expect(breaks({ ended: true })).toHaveLength(1);
    // English keeps the space, so copied text doesn't run together.
    expect(breaks({ debut: 'June 22, 2024' }, 'en')).toEqual([['.', ' ', expect.any(String)]]);
    // One sentence: no break and no empty line.
    expect(breaks({ direction: null, partner: null })).toEqual([]);
  });

  it('keeps the branch and unit as links', () => {
    const parts = buildTalentSummary(talent(), ja.summary.talent, 'ja');
    expect(parts.filter((part) => part.href).map((part) => part.testId)).toEqual([
      'talent-branch-link',
      'talent-unit-link',
    ]);
  });

  it('names and links both groups of someone in two (#654)', () => {
    const fubuki = (locale: 'ja' | 'en') =>
      talent({
        name: locale === 'ja' ? '白上フブキ' : 'Shirakami Fubuki',
        branch: { label: 'hololive JP', href: `/${locale}/branches/jp` },
        units: [
          {
            label: locale === 'ja' ? '1期生' : 'Gen 1',
            href: `/${locale}/talents?group=gen1`,
          },
          {
            label: locale === 'ja' ? 'ゲーマーズ' : 'Gamers',
            href: `/${locale}/talents?group=gamers`,
          },
        ],
        debut: locale === 'ja' ? '2018年6月1日' : 'June 1, 2018',
        direction: null,
        partner: null,
      });
    expect(text(fubuki('ja'))).toBe(
      '白上フブキは、hololive JP の1期生、ゲーマーズのタレントで、2018年6月1日にデビューしました。',
    );
    expect(text(fubuki('en'), 'en')).toBe(
      'Shirakami Fubuki is a member of hololive JP’s Gen 1 and Gamers who debuted on June 1, 2018.',
    );
    expect(
      buildTalentSummary(fubuki('ja'), ja.summary.talent, 'ja')
        .filter((part) => part.testId === 'talent-unit-link')
        .map(({ text: label, href }) => [label, href]),
    ).toEqual([
      ['1期生', '/ja/talents?group=gen1'],
      ['ゲーマーズ', '/ja/talents?group=gamers'],
    ]);
  });

  it('says it in English', () => {
    expect(
      text(
        talent({
          name: 'Elizabeth Rose Bloodflame',
          debut: 'June 22, 2024',
          partner: { name: 'Gigi Murin', sessions: 147 },
        }),
        'en',
      ),
    ).toBe(
      'Elizabeth Rose Bloodflame is a member of hololive EN’s Justice who debuted on June 22, 2024. Many of their videos in 2026 are games (42.6%) or song and dance (34.0%), and they have streamed most often with Gigi Murin (147 collabs).',
    );
  });

  it('says it in the past for someone whose activity ended, with no end date', () => {
    const graduate = (more: Partial<TalentSummaryInput> = {}) =>
      talent({
        name: '湊あくあ',
        branch: { label: 'hololive JP', href: '/ja/branches/jp' },
        units: [{ label: '2期生', href: '/ja/talents?group=jp_gen2' }],
        debut: '2018年8月8日',
        debutYear: 2018,
        direction: { ...DIRECTION, years: [2023, 2024] },
        partner: { name: '紫咲シオン', sessions: 80 },
        ended: true,
        ...more,
      });
    expect(text(graduate())).toBe(
      '湊あくあは、2018年8月8日にhololive JP の2期生としてデビューし、現在は配信をしていません。2024年の動画はゲーム（42.6%）と歌と踊り（34.0%）が多く、よく一緒に配信していたのは紫咲シオン（80回）です。',
    );
    expect(
      text(
        graduate({
          name: 'Minato Aqua',
          units: [{ label: 'Gen 2', href: null }],
          debut: 'August 8, 2018',
        }),
        'en',
      ),
    ).toBe(
      'Minato Aqua debuted on August 8, 2018 with hololive JP’s Gen 2 and is no longer streaming. Many of their videos in 2024 were games (42.6%) or song and dance (34.0%), and they streamed most often with 紫咲シオン (80 collabs).',
    );
    // Never 「のタレントで」 / "is a member": they aren't one now.
    expect(text(graduate())).not.toContain('のタレントで');
    expect(text(graduate({ direction: null, partner: null }), 'en')).not.toContain('is a member');
    // One kind, and the partner alone, in the past too.
    const one = graduate({
      direction: {
        ...DIRECTION,
        years: [2024],
        rows: [{ group: 'game', shares: [60], max: 60 }],
      },
      partner: null,
    });
    expect(text(one)).toMatch(/2024年の動画はゲームがいちばん多かったです（60\.0%）。$/);
    expect(text(graduate({ direction: null }), 'en')).toMatch(
      /They streamed most often with 紫咲シオン \(80 collabs\)\.$/,
    );
  });

  it('says 「デビューしてからの」 for someone who debuted in the chart’s year, with one kind under 15%', () => {
    const direction: TalentDirection = {
      ...DIRECTION,
      years: [2026],
      rows: [
        { group: 'game', shares: [50], max: 50 },
        { group: 'music', shares: [10], max: 10 },
      ],
    };
    expect(
      text(
        talent({
          name: '熱千めら',
          branch: { label: 'hololive JP', href: '/ja/branches/jp' },
          units: [{ label: 'アソビ★まわり隊！', href: null }],
          debut: '2026年9月24日',
          debutYear: 2026,
          direction,
          partner: { name: '百灯キョーコ', sessions: 7 },
        }),
      ),
    ).toBe(
      '熱千めらは、hololive JP のアソビ★まわり隊！のタレントで、2026年9月24日にデビューしました。デビューしてからの動画はゲームがいちばん多く（50.0%）、よく一緒に配信してきたのは百灯キョーコ（7回）です。',
    );
  });

  it('drops the partner, the kinds, or both, when there are none', () => {
    expect(text(talent({ partner: null }))).toMatch(
      /2026年の動画はゲーム（42\.6%）と歌と踊り（34\.0%）が多いです。$/,
    );
    expect(text(talent({ direction: null }))).toMatch(
      /デビューしました。よく一緒に配信してきたのはジジ・ムリン（147回）です。$/,
    );
    expect(text(talent({ direction: null, partner: null }))).toMatch(/デビューしました。$/);
    expect(text(talent({ direction: null, partner: { name: 'A', sessions: 1 } }), 'en')).toMatch(
      /They have streamed most often with A \(1 collab\)\.$/,
    );
  });

  it('names the second kind from 15% as the chart shows it, and never Shorts or other', () => {
    const at = (music: number) =>
      topKinds({
        ...DIRECTION,
        rows: [
          { group: 'game', shares: [0, 60], max: 60 },
          { group: 'music', shares: [0, music], max: music },
        ],
      }).kinds.map((kind) => kind.group);
    expect(at(15)).toEqual(['game', 'music']);
    // Shown as 「15.0%」, so it is named.
    expect(at(14.96)).toEqual(['game', 'music']);
    expect(at(14.94)).toEqual(['game']);
    expect(topKinds(DIRECTION).kinds.map((kind) => kind.group)).toEqual(['game', 'music']);
    expect(topKinds(null)).toEqual({ kinds: [], largest: false });
  });

  // One kind named, with the rows in the chart's last year.
  const oneKind = (rows: TalentDirection['rows']) =>
    talent({ direction: { ...DIRECTION, years: [2026], rows }, partner: null });

  it('says 「いちばん」 / "the largest share" only when the kind is the largest row of all', () => {
    const rows: TalentDirection['rows'] = [
      { group: 'game', shares: [40], max: 40 },
      { group: 'music', shares: [10], max: 10 },
      { group: 'shorts', shares: [30], max: 30 },
      { group: 'other', shares: [20], max: 20 },
    ];
    expect(text(oneKind(rows))).toMatch(/2026年の動画はゲームがいちばん多いです（40\.0%）。$/);
    expect(text(oneKind(rows), 'en')).toMatch(
      /The largest share of their videos in 2026 is games \(40\.0%\)\.$/,
    );
  });

  it('doesn’t say 「いちばん」 when Shorts are the largest row', () => {
    const rows: TalentDirection['rows'] = [
      { group: 'game', shares: [30], max: 30 },
      { group: 'music', shares: [5], max: 5 },
      { group: 'shorts', shares: [55], max: 55 },
      { group: 'other', shares: [10], max: 10 },
    ];
    expect(text(oneKind(rows))).toMatch(/2026年の動画はゲーム（30\.0%）が多いです。$/);
    expect(text(oneKind(rows))).not.toContain('いちばん');
    expect(text(oneKind(rows), 'en')).toMatch(
      /Many of their videos in 2026 are games \(30\.0%\)\.$/,
    );
  });

  it('doesn’t say 「いちばん」 when その他 is the largest row, or ties with the kind', () => {
    const rows = (other: number): TalentDirection['rows'] => [
      { group: 'chatting', shares: [35], max: 35 },
      { group: 'other', shares: [other], max: other },
    ];
    expect(text(oneKind(rows(45)))).toMatch(/2026年の動画は雑談（35\.0%）が多いです。$/);
    expect(text(oneKind(rows(35)))).not.toContain('いちばん');
    expect(text({ ...oneKind(rows(45)), partner: { name: 'A', sessions: 2 } }, 'en')).toMatch(
      /Many of their videos in 2026 are chatting \(35\.0%\), and they have streamed most often with A \(2 collabs\)\.$/,
    );
    expect(text({ ...oneKind(rows(45)), partner: { name: 'A', sessions: 2 } })).toMatch(
      /2026年の動画は雑談（35\.0%）が多く、よく一緒に配信してきたのはA（2回）です。$/,
    );
  });

  it('compares the shares as the chart shows them: a tie there is no 「いちばん」', () => {
    const rows = (other: number): TalentDirection['rows'] => [
      { group: 'game', shares: [35.04], max: 35.04 },
      { group: 'other', shares: [other], max: other },
    ];
    // Both are 「35.0%」 on the chart.
    expect(topKinds({ ...DIRECTION, years: [2026], rows: rows(34.96) }).largest).toBe(false);
    expect(text(oneKind(rows(34.96)))).toMatch(/2026年の動画はゲーム（35\.0%）が多いです。$/);
    // 「35.0%」 against 「34.9%」.
    expect(topKinds({ ...DIRECTION, years: [2026], rows: rows(34.94) }).largest).toBe(true);
  });

  it('names no kind when even the largest is under 15% as shown, as when Shorts are most', () => {
    const rows: TalentDirection['rows'] = [
      { group: 'game', shares: [3], max: 3 },
      { group: 'music', shares: [2], max: 2 },
      { group: 'shorts', shares: [90], max: 90 },
      { group: 'other', shares: [5], max: 5 },
    ];
    expect(topKinds({ ...DIRECTION, years: [2026], rows })).toEqual({
      kinds: [],
      largest: false,
    });
    // No 「ゲーム（3.0%）が多い」: the sentence ends after the debut, or names only the partner.
    expect(text(oneKind(rows))).toMatch(/デビューしました。$/);
    expect(text({ ...oneKind(rows), partner: { name: 'A', sessions: 2 } }, 'en')).toMatch(
      /debuted on 2024年6月22日\. They have streamed most often with A \(2 collabs\)\.$/,
    );
    // 「14.96%」 is shown as 「15.0%」, so it is named.
    const close = rows.map((row) => (row.group === 'game' ? { ...row, shares: [14.96] } : row));
    expect(text(oneKind(close))).toMatch(/2026年の動画はゲーム（15\.0%）が多いです。$/);
  });
});

const video = (id: string, more: Partial<MusicVideo> = {}): MusicVideo => ({
  id,
  title: id,
  hostId: 'suisei',
  participantIds: ['suisei'],
  startedAt: '2024-03-22T12:00:00Z',
  durationMin: 4,
  kind: 'solo',
  tags: ['cover', 'bibbidiba'],
  viewCount: 100,
  likeCount: null,
  commentCount: null,
  ...more,
});

describe('buildSongSummary', () => {
  const format = {
    number: number('ja'),
    date: (iso: string) => iso.slice(0, 10),
    views: (value: number) => `${value}`,
    name: ({ hostId }: MusicVideo) =>
      ({ suisei: '星街すいせい', miko: 'さくらみこ' })[hostId] ?? hostId,
  };
  const text = (videos: MusicVideo[], talents = 2) =>
    summaryText(
      buildSongSummary(
        'ビビデバ',
        videos,
        pickSongHero(videos),
        talents,
        ja.summary.song,
        format,
        'ja',
      ),
    );

  it('says the kind most videos are, when the first is the most viewed', () => {
    const videos = [
      video('a', { viewCount: 900 }),
      video('b', { tags: ['dance'], title: '踊ってみた', startedAt: '2024-04-01T00:00:00Z' }),
      video('c', { tags: ['dance'], title: '踊ってみた', startedAt: '2024-05-01T00:00:00Z' }),
    ];
    expect(text(videos)).toBe(
      'ビビデバには、ホロライブの2人による動画が3本あり、そのうち2本が踊ってみたです。最初に投稿したのは星街すいせい（2024-03-22）で、その動画がいちばん見られています（900回）。',
    );
  });

  it('names the most viewed apart, and leaves the kind out under half', () => {
    const videos = [
      video('a', { tags: ['original'] }),
      video('b', {
        hostId: 'miko',
        startedAt: '2025-01-01T00:00:00Z',
        viewCount: 5000,
      }),
      video('c', { tags: ['dance'], title: '踊ってみた', startedAt: '2025-02-01T00:00:00Z' }),
    ];
    expect(text(videos)).toBe(
      'ビビデバには、ホロライブの2人による動画が3本あります。最初に投稿したのは星街すいせい（2024-03-22）で、いちばん見られているのはさくらみこの動画（5000回）です。',
    );
    // Two sentences at most, in English too: the first and the most viewed are one.
    const english = summaryText(
      buildSongSummary(
        'Bibbidiba',
        videos,
        pickSongHero(videos),
        2,
        en.summary.song,
        {
          ...format,
          name: ({ hostId }) => (hostId === 'miko' ? 'Sakura Miko' : 'Hoshimachi Suisei'),
        },
        'en',
      ),
    );
    expect(english).toBe(
      'Bibbidiba has 3 videos by 2 hololive talents. The first was posted by Hoshimachi Suisei (2024-03-22), and the most viewed is Sakura Miko’s (5000 views).',
    );
    expect(english.match(/\.(\s|$)/g)).toHaveLength(2);
    expect(text(videos).match(/。/g)).toHaveLength(2);
  });

  /** An original after someone else's cover (#616). */
  const MV = { tags: ['original'], startedAt: '2024-04-01T00:00:00Z' };
  const COVER = { hostId: 'miko' };
  const english = (videos: MusicVideo[]) =>
    summaryText(
      buildSongSummary(
        'Bibbidiba',
        videos,
        pickSongHero(videos),
        2,
        en.summary.song,
        {
          ...format,
          name: ({ hostId }) => (hostId === 'miko' ? 'Sakura Miko' : 'Hoshimachi Suisei'),
        },
        'en',
      ),
    );

  it.each([
    [
      'the most viewed',
      { viewCount: 900 },
      100,
      '星街すいせいが2024-04-01に投稿したオリジナル曲の動画が、いちばん見られています（900回）。',
      'The most viewed is an original song posted by Hoshimachi Suisei on 2024-04-01 (900 views).',
    ],
    [
      'not the most viewed',
      { viewCount: 5 },
      100,
      '星街すいせいが2024-04-01にオリジナル曲の動画を投稿していて、いちばん見られているのはさくらみこの動画（100回）です。',
      'Hoshimachi Suisei posted an original song on 2024-04-01, and the most viewed video is Sakura Miko’s (100 views).',
    ],
    [
      'beside an unknown count',
      { viewCount: 900 },
      null,
      '星街すいせいが2024-04-01にオリジナル曲の動画を投稿しています。',
      'Hoshimachi Suisei posted an original song on 2024-04-01.',
    ],
  ])('names a video that is not the first, when it is %s', (_, mv, coverViews, japanese, inEnglish) => {
    const videos = [
      video('cover', { ...COVER, viewCount: coverViews }),
      video('mv', { ...MV, ...mv }),
    ];
    expect(text(videos)).toBe(`ビビデバには、ホロライブの2人による動画が2本あります。${japanese}`);
    expect(english(videos)).toBe(`Bibbidiba has 2 videos by 2 hololive talents. ${inEnglish}`);
  });

  it('says what kind it is after a Short of the same person', () => {
    const videos = [
      video('short', { durationMin: 1, viewCount: 5 }),
      video('full', { startedAt: '2024-05-01T00:00:00Z' }),
    ];
    expect(text(videos, 1)).toMatch(
      /。星街すいせいが2024-05-01に投稿した歌ってみたの動画が、いちばん見られています（100回）。$/,
    );
  });

  it('says nothing about views when every count is hidden', () => {
    expect(text([video('a', { viewCount: null }), video('b', { viewCount: null })], 1)).toBe(
      'ビビデバには、ホロライブの1人による動画が2本あり、すべて歌ってみたです。最初に投稿したのは星街すいせい（2024-03-22）です。',
    );
  });

  it('says a single video in its own words, in English too', () => {
    expect(text([video('a', { tags: ['original'] })], 1)).toBe(
      'HoloSphere にあるビビデバの動画は、まだ星街すいせいが2024-03-22に公開したオリジナル曲の1本だけです。',
    );
    expect(
      summaryText(
        buildSongSummary(
          'Bibbidiba',
          [video('a')],
          video('a'),
          1,
          en.summary.song,
          { ...format, name: () => 'Hoshimachi Suisei' },
          'en',
        ),
      ),
    ).toBe(
      'HoloSphere has one video of Bibbidiba so far: a cover posted by Hoshimachi Suisei on 2024-03-22.',
    );
  });

  it('is empty with no video, and lets the title wrap', () => {
    expect(text([])).toBe('');
    const [title] = buildSongSummary(
      'ビビデバ',
      [video('a')],
      video('a'),
      1,
      ja.summary.song,
      format,
      'ja',
    );
    // A wrapping value is plain text, one part with the words around it.
    expect(title).toEqual({ text: 'HoloSphere にあるビビデバの動画は、まだ' });
  });
});

describe('buildTalentMusicSummary', () => {
  const song = (id: string, year: number, original: boolean) =>
    video(id, { tags: [original ? 'original' : 'cover'], startedAt: `${year}-06-01T03:00:00Z` });
  const text = (songs: MusicVideo[], locale: 'ja' | 'en' = 'ja') =>
    summaryText(
      buildTalentMusicSummary(
        locale === 'ja' ? '星街すいせい' : 'Hoshimachi Suisei',
        songs,
        (locale === 'ja' ? ja : en).summary.talentMusic,
        number(locale),
        locale,
      ),
    );

  it('says equal kinds with ずつ, and the newest year apart (HU-pages-sp)', () => {
    const songs = [
      song('a', 2026, true),
      song('b', 2026, true),
      song('c', 2024, false),
      song('d', 2023, false),
    ];
    expect(text(songs)).toBe(
      '星街すいせいの歌は、オリジナル曲と歌ってみたが2本ずつです。2026年に出た2本は、すべてオリジナル曲です。',
    );
  });

  it('counts both kinds, and both in the newest year, in English', () => {
    const songs = [song('a', 2026, true), song('b', 2026, false), song('c', 2024, false)];
    expect(text(songs, 'en')).toBe(
      'Hoshimachi Suisei has 1 original and 2 covers. In 2026, they released 1 original and 1 cover.',
    );
  });

  it('says one song, a year of one, and leaves the year out when it is every song', () => {
    expect(text([song('a', 2026, false)])).toBe(
      '星街すいせいの歌は、いまのところ歌ってみたの1本です。',
    );
    expect(text([song('a', 2026, true), song('b', 2024, true)])).toBe(
      '星街すいせいの歌は、2本すべてオリジナル曲です。2026年に出た1本はオリジナル曲です。',
    );
    expect(text([song('a', 2026, false), song('b', 2026, false)])).toBe(
      '星街すいせいの歌は、2本すべて歌ってみたです。',
    );
    expect(text([])).toBe('');
  });
});

const pair = (more: Partial<PairSummary> = {}): PairSummary => ({
  total: 145,
  videos: 253,
  shorts: 2,
  byHost: { first: 70, second: 80, others: 10 },
  years: [
    { year: 2020, count: 7 },
    { year: 2022, count: 34 },
    { year: 2023, count: 34 },
  ],
  firstAt: '2020-10-10T12:00:00Z',
  lastAt: '2026-09-10T12:00:00Z',
  ...more,
});

describe('buildPairSummary', () => {
  const month = (locale: string) => (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      timeZone: 'Asia/Tokyo',
    }).format(new Date(iso));
  const text = (summary: PairSummary, locale: 'ja' | 'en' = 'ja') =>
    summaryText(
      buildPairSummary(
        locale === 'ja'
          ? { first: '兎田ぺこら', second: '獅白ぼたん' }
          : { first: 'Usada Pekora', second: 'Shishiro Botan' },
        summary,
        (locale === 'ja' ? ja : en).summary.pair,
        { number: number(locale), month: month(locale) },
        locale,
      ),
    );

  it('says the period, the count and the first busiest year, without their generations', () => {
    expect(text(pair())).toBe(
      '兎田ぺこらと獅白ぼたんは、2020年10月から2026年9月までに、145回同じ企画に出ています。いちばん多かったのは2022年の34回です。',
    );
    expect(text(pair(), 'en')).toBe(
      'Usada Pekora and Shishiro Botan were in 145 collabs together from October 2020 to September 2026. The most in one year was 34 in 2022.',
    );
  });

  it('says one month once, no busiest year for one year, and nothing without a collab', () => {
    const one = pair({
      total: 1,
      years: [{ year: 2026, count: 1 }],
      firstAt: '2026-09-01T00:00:00Z',
      lastAt: '2026-09-02T00:00:00Z',
    });
    expect(text(one)).toBe('兎田ぺこらと獅白ぼたんは、2026年9月に1回同じ企画に出ています。');
    expect(text(pair({ total: 0, years: [], firstAt: null, lastAt: null }))).toBe('');
  });
});

describe('buildBranchSummary', () => {
  const debuts: Record<string, string> = {
    a: '2018-01-01',
    b: '2019-01-01',
    c: '2026-09-24',
    d: '2026-09-24',
  };
  const member = (talentId: string, generation: BranchMember['generation']): BranchMember => ({
    talentId,
    generation,
  });
  const text = (members: BranchMember[], locale: 'ja' | 'en' = 'ja') =>
    summaryText(
      buildBranchSummary(
        'JP',
        members,
        (id) => debuts[id],
        (generation) =>
          ({
            gen0: locale === 'ja' ? '0期生' : 'Gen 0',
            gen1: locale === 'ja' ? '1期生' : 'Gen 1',
            asobimawaritai: 'アソビ★まわり隊！',
          })[generation as string] ?? generation,
        (locale === 'ja' ? ja : en).summary.branch,
        number(locale),
      ),
    );

  it('says from the first group to the newest, the groups and the members', () => {
    const members = [
      member('a', 'gen0'),
      member('b', 'gen1'),
      member('c', 'asobimawaritai'),
      member('d', 'asobimawaritai'),
    ];
    expect(text(members)).toBe(
      'hololive JP では、0期生から2026年デビューのアソビ★まわり隊！まで、3グループの4人のタレントが活動しています。',
    );
    expect(text(members, 'en')).toBe(
      'hololive JP has 4 active talents in 3 groups, from Gen 0 to アソビ★まわり隊！ (debuted 2026).',
    );
  });

  it("doesn't count a group twice for someone in two (#654)", () => {
    const [aki, fubuki, mio] = [
      member('a', 'gen1'),
      member('fubuki', 'gamers'),
      member('b', 'gamers'),
    ];
    expect(text([aki, fubuki, mio], 'en')).toContain('3 active talents in 2 groups');
  });

  it('says one group, and nothing with nobody', () => {
    expect(text([member('a', 'gen0')], 'en')).toBe('hololive JP has 1 active talent in Gen 0.');
    expect(text([])).toBe('');
  });

  it('leaves the range out when the newest is in the first group', () => {
    expect(text([member('c', 'gen0'), member('a', 'gen1')])).toBe(
      'hololive JP では、2グループの2人のタレントが活動しています。',
    );
  });
});

describe('buildHomeSummary', () => {
  it('says the number of songs, or nothing', () => {
    expect(summaryText(buildHomeSummary(ja.summary.home, 2949, number('ja')))).toBe(
      'ホロライブのタレントが歌ってきた2,949曲を、曲名やタレント名から探せます。',
    );
    expect(buildHomeSummary(en.summary.home, 0, number('en'))).toEqual([]);
  });

  it('says "1 song", not "1 songs", in English', () => {
    expect(summaryText(buildHomeSummary(en.summary.home, 1, number('en')))).toBe(
      'Search the 1 song hololive talents have sung, by song title or talent name.',
    );
    expect(summaryText(buildHomeSummary(en.summary.home, 2949, number('en')))).toBe(
      'Search the 2,949 songs hololive talents have sung, by song title or talent name.',
    );
    expect(summaryText(buildHomeSummary(ja.summary.home, 1, number('ja')))).toBe(
      'ホロライブのタレントが歌ってきた1曲を、曲名やタレント名から探せます。',
    );
  });
});
