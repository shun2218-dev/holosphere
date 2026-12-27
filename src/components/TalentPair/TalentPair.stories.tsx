import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { buildPairData } from '@/domain/talent/pair-summary';
import {
  firstSessionRow,
  isSmallPair,
  mostWatchedRow,
  PAIR_SHORTS_PREVIEW,
  type PairHost,
  type TalentPair as PairOfTalents,
  type PairSort,
  type PairStreamFact,
  selectPairPage,
} from '@/domain/talent/talent-pair';
import { pairNameColors, pairTheme, talentNameColor } from '@/domain/talent/talent-theme';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';

import { TalentPair, type TalentPairPerson, type TalentPairProps } from './TalentPair';

const talentOf = (id: string) => {
  const talent = TALENTS.find((t) => t.id === id);
  if (!talent) throw new Error(`${id} isn't in the roster`);
  return talent;
};

const personOf = (
  id: string,
  locale: Locale,
  nameColor: string | null = talentNameColor(talentOf(id).color),
): TalentPairPerson => {
  const talent = talentOf(id);
  return {
    id: talent.id,
    name: localizedTalentName(talent, locale),
    color: talent.color,
    nameColor,
    picture: TALENT_PICTURES.find((p) => p.talentId === talent.id),
  };
};

/** Two people of the roster, in the URL's order (whose page you came from first). */
function people(first: string, second: string, locale: Locale = 'ja') {
  const [a, b] = [talentOf(first), talentOf(second)];
  const theme = pairTheme(a.color, b.color);
  const names = pairNameColors(theme, a.color, b.color);
  return {
    first: personOf(first, locale, names.first),
    second: personOf(second, locale, names.second),
    theme,
  };
}

const SUISEI_MIKO = people('hoshimachi-suisei', 'miko');
const SUISEI_MIKO_PAIR: PairOfTalents = { first: 'hoshimachi-suisei', second: 'miko' };

const fact = (
  id: string,
  startedAt: string,
  hostId: string,
  title: string,
  durationMin: number,
  views: number | null = null,
): PairStreamFact => ({ id, startedAt, hostId, title, durationMin, tags: [], views });

/** The design's rows (HP-pc), with pictures that exist: the newest. */
const DESIGNED: PairStreamFact[] = [
  fact(
    'SM-kz6n2XGc',
    '2026-11-25T11:00:00Z',
    'hoshimachi-suisei',
    '【3DでVRホラー】きんじょーずで挑戦‼️頑張ったら告知ができる人たち【星街すいせい / ＃ほしまちすたじお】',
    69,
    412_000,
  ),
  fact(
    'cNL9fTlnW38',
    '2026-10-08T12:00:00Z',
    'towa',
    '【 重大告知あり 】１０８の日がキタ✨️ホロライブガールズコレクション⁉️【 常闇トワ/ホロライブ 】',
    61,
    233_000,
  ),
  fact(
    'ACvWie_jpi8',
    '2026-10-07T12:00:00Z',
    'miko',
    '【みんなでティア表】みんなでティア表で理解度をあげていくにぇええええええええ！！！【#ホロでティア表】',
    61,
    198_000,
  ),
  // One event from three channels (#426): Fubuki started an hour early, and the
  // shared hashtag joins her view.
  fact(
    'e4khfv6cZvQ',
    '2026-10-01T12:59:29Z',
    'hoshimachi-suisei',
    '【#マイクラ肝試し2026】みんなで怯えにいく【星街すいせい / #フブみこめっとさん】',
    145,
    521_000,
  ),
  fact(
    'kimo-miko',
    '2026-10-01T12:59:00Z',
    'miko',
    '【#マイクラ肝試し2026】今年も３人で肝試しにいくにぇ！！👻【さくらみこ】',
    146,
    480_000,
  ),
  fact(
    'kimo-fubuki',
    '2026-10-01T11:59:00Z',
    'fubuki',
    '【＃マイクラ肝試し2026】今年のふぶみこめっとさんは大冒険ー★【白上フブキ】',
    204,
    350_000,
  ),
  fact(
    's9zHPReS72Y',
    '2026-09-25T12:00:00Z',
    'miko',
    '【 凸待ちアリ同時視聴】#アソビまわり隊 初配信を見るにぇえええええええええええ！！【 #miComet /さくらみこ】',
    150,
    301_000,
  ),
  fact(
    'YBetvNAkHuo',
    '2026-09-24T12:00:00Z',
    'hoshimachi-suisei',
    '【凸待ちアリ同時視聴】#アソビまわり隊 初配信を見る‼‼🤩【星街すいせい / #miComet】',
    159,
    288_000,
  ),
  // The first collab: three channels' views of one game night.
  fact(
    'u-RuvdaQU-Q',
    '2019-07-23T12:00:00Z',
    'miko',
    '【さくらみこ視点】Project Winter×ホロライブ【#雪山ホロ人狼】',
    120,
    640_000,
  ),
  fact(
    'winter-fubuki',
    '2019-07-23T12:01:00Z',
    'fubuki',
    '【#雪山ホロ人狼】白上視点',
    122,
    410_000,
  ),
  fact('winter-mio', '2019-07-23T12:02:00Z', 'mio', '【#雪山ホロ人狼】ミオ視点', 121, 220_000),
  // The most watched: an MV on Suisei's channel.
  fact(
    '9yBLZKFKXyg',
    '2022-01-27T10:00:00Z',
    'hoshimachi-suisei',
    'アニマル / miComet(cover)',
    4,
    17_261_000,
  ),
];

/** How many more each year: 330 sessions in all from 2019, each its own. */
const MORE_BY_YEAR = [
  [2019, 2],
  [2020, 15],
  [2021, 36],
  [2022, 42],
  [2023, 60],
  [2024, 100],
  [2025, 61],
  [2026, 14],
] as const;
const HOSTS = ['hoshimachi-suisei', 'miko', 'miko', 'hoshimachi-suisei', 'miko', 'towa'];

/** The design's Shorts (HP-pc), then two more: eight, so the strip has 「すべて見る」. */
const SHORTS: PairStreamFact[] = [
  ['-LYUraxuzJc', '2026-12-04T03:00:00Z', 'なんでわからないの！！！ #shorts #ホロライブ切り抜き'],
  ['6NGG3Ka4R88', '2026-10-12T03:00:00Z', '【手書き】5分で作った曲が酷すぎる／みりきら'],
  [
    'Ztn0L5hqTq8',
    '2026-09-13T03:00:00Z',
    'みこめっと会議すいちゃんが何言ってるかわからないみこち…',
  ],
  ['wf0nLNq9Zt8', '2026-08-14T03:00:00Z', '【結婚⁉】推しカメラ #お子様バッテリー で未完成婚姻論'],
  ['9caAYEEkRac', '2026-07-04T03:00:00Z', 'ワードで魔法が使える悲劇のみこめっと⁉️#手描き切り抜き'],
  ['Phr0zbQ-6dI', '2026-06-12T03:00:00Z', '裏切りのふぶみこめっとさん… ⁉️#手描き切り抜き'],
  ['short-7', '2026-05-02T03:00:00Z', 'みこめっと、5月の思い出 #shorts'],
  ['short-8', '2026-04-01T03:00:00Z', 'エイプリルフールのみこめっと #shorts'],
].map(([id, startedAt, title], i) =>
  fact(id, startedAt, i % 2 === 0 ? 'miko' : 'hoshimachi-suisei', title, 1),
);

/** Every video of the stories: the numbers all come from these. */
const STREAMS: PairStreamFact[] = [
  ...DESIGNED,
  ...SHORTS,
  ...MORE_BY_YEAR.flatMap(([year, count]) => {
    // Spread over the year, from March (up to early September in 2026, before the
    // designed rows).
    const last = year === 2026 ? Date.UTC(year, 8, 10, 12) : Date.UTC(year, 11, 28, 12);
    const firstOf = Date.UTC(year, 2, 10, 12);
    return Array.from({ length: count }, (_, i) =>
      fact(
        `${year}-${i}`,
        new Date(last - Math.round(((last - firstOf) * i) / count)).toISOString(),
        HOSTS[(year + i) % HOSTS.length],
        `【#miComet】${year}年の配信 その${count - i}`,
        45 + ((year + i * 37) % 150),
        i % 7 === 0 ? null : 20_000 + ((year * 31 + i * 7919) % 400_000),
      ),
    );
  }),
];

/** What the page gets for these videos, this pair, filter, sort and page. */
function view(
  facts: readonly PairStreamFact[],
  pair: PairOfTalents,
  query: { host?: PairHost | null; sort?: PairSort; page?: number; allShorts?: boolean } = {},
  locale: Locale = 'ja',
): Omit<
  TalentPairProps,
  'first' | 'second' | 'importedThrough' | 'labels' | 'breadcrumbLabel' | 'summaryLabels' | 'locale'
> {
  const data = buildPairData(facts, pair);
  const small = isSmallPair(data.summary);
  const host = small ? null : (query.host ?? null);
  const sort = small ? 'newest' : (query.sort ?? 'newest');
  const list = selectPairPage(data.sessions, pair, { host, sort, page: query.page ?? 1 });
  const peopleById: Record<string, TalentPairPerson> = {};
  for (const video of facts) {
    if (video.hostId !== pair.first && video.hostId !== pair.second) {
      peopleById[video.hostId] = personOf(video.hostId, locale);
    }
  }
  return {
    people: peopleById,
    summary: data.summary,
    host,
    sort,
    filteredCount: list.filteredCount,
    page: list.page,
    totalPages: list.totalPages,
    rows: list.rows,
    firstCollab: firstSessionRow(data.sessions, pair),
    mostWatched: small ? null : mostWatchedRow(data.sessions, pair),
    shorts: query.allShorts ? data.shorts : data.shorts.slice(0, PAIR_SHORTS_PREVIEW),
    allShorts: !!query.allShorts && data.shorts.length > PAIR_SHORTS_PREVIEW,
  };
}

const meta = {
  title: 'Talent/TalentPair',
  component: TalentPair,
  parameters: { layout: 'fullscreen' },
  args: {
    first: SUISEI_MIKO.first,
    second: SUISEI_MIKO.second,
    ...view(STREAMS, SUISEI_MIKO_PAIR),
    importedThrough: '2026-12-04T10:00:00Z',
    labels: ja.talent.pair,
    breadcrumbLabel: ja.nav.breadcrumb,
    summaryLabels: ja.summary.pair,
    locale: 'ja' as const,
  },
  decorators: [
    (Story, { args }) => {
      const theme = pairTheme(args.first.color, args.second.color);
      return (
        <TalentTheme theme={theme?.page ?? null} gradient={theme}>
          <div className="mx-auto max-w-[1280px] px-5 py-8 sm:py-12 md:px-10">
            <Story />
          </div>
        </TalentTheme>
      );
    },
  ],
} satisfies Meta<typeof TalentPair>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The design (HP-pc): the count, the years with their numbers, the first collab and
 * the most watched, the sort and the filters, the first page of collabs, the Shorts.
 */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      '星街すいせい と さくらみこ',
    );
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('一緒に出た企画338回');
    // When, how many and the busiest year, under their names (#445)…
    await expect(canvas.getByTestId('pair-summary')).toHaveTextContent(
      '星街すいせいとさくらみこは、2019年7月から2026年11月までに、338回同じ企画に出ています。いちばん多かったのは2024年の100回です。',
    );
    // …so the period is no longer in the note.
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      /^動画は350本（うち Shorts 8本）。同じ企画をそれぞれのチャンネルで配信したときは、1回と数えます。動画は2026年12月4日まで取り込み済み。$/,
    );
    // Every year's number over its bar; the most and the latest stand out.
    await expect(canvas.getByTestId('pair-years-peak')).toHaveTextContent(
      'いちばん多いのは2024年の100回',
    );
    await expect(canvas.getByTestId('pair-year-count-2021')).toHaveTextContent('36');
    await expect(canvas.getByTestId('pair-year-2026').className).toContain('bg-accent');
    await expect(canvas.getByText('2026年は12月4日まで。Shorts は入っていません。')).toBeVisible();
    // The highlights.
    await expect(canvas.getByTestId('pair-first-collab')).toHaveTextContent(
      '最初のコラボ【さくらみこ視点】Project Winter×ホロライブ【#雪山ホロ人狼】（新しいタブで開きます）さくらみこの配信・ほかに2つの視点2019年7月23日',
    );
    await expect(canvas.getByTestId('pair-most-watched')).toHaveTextContent(
      'いちばん見られた回アニマル / miComet(cover)（新しいタブで開きます）星街すいせいのチャンネル・2022年1月27日1,726万回再生',
    );
    // Sort tabs, then filters that count collabs, which overlap.
    const sort = within(canvas.getByTestId('pair-sort')).getAllByRole('link');
    await expect(sort.map((tab) => tab.textContent)).toEqual(['新しい順', '古い順', '再生数順']);
    await expect(sort[0]).toHaveAttribute('aria-current', 'true');
    await expect(sort[2]).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?sort=views',
    );
    const filter = within(canvas.getByTestId('pair-filter')).getAllByRole('link');
    await expect(filter.map((chip) => chip.textContent)).toEqual([
      'すべて338回',
      '星街すいせいの配信114回',
      'さくらみこの配信168回',
      'ほかの人の配信59回',
    ]);
    await expect(filter[2]).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?host=miko',
    );
    await expect(canvas.getByTestId('pair-filter-note')).toHaveTextContent(
      '両方の配信がある企画は、両方に入ります。',
    );
    // One row per collab: Suisei's view, the others under it.
    await expect(canvas.getByTestId('pair-row-e4khfv6cZvQ')).toHaveTextContent(
      '2026年10月1日・星街すいせいの配信',
    );
    await expect(canvas.getByTestId('pair-row-povs-e4khfv6cZvQ')).toHaveTextContent(
      'ほかの視点白上フブキ3時間24分さくらみこ2時間26分',
    );
    await expect(canvas.queryByTestId('pair-row-kimo-miko')).toBeNull();
    await expect(canvas.getByTestId('pair-row-host-cNL9fTlnW38')).toHaveTextContent(
      '常闇トワの配信',
    );
    // Each column cell names its number for a screen reader (the header is hidden).
    await expect(canvas.getByTestId('pair-row-views-SM-kz6n2XGc')).toHaveTextContent(
      '再生数 41.2万',
    );
    await expect(canvas.getByTestId('pair-row-length-SM-kz6n2XGc')).toHaveTextContent(/^長さ /);
    await expect(canvas.getByTestId('pair-more')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?page=2#pair-list',
    );
    await expect(canvas.getByRole('navigation', { name: 'ページ送り' })).toHaveTextContent(
      'あと308回',
    );
    // The Shorts strip: six, and the way to all eight.
    await expect(
      within(canvas.getByTestId('pair-shorts-list')).getAllByRole('listitem'),
    ).toHaveLength(6);
    await expect(canvas.getByTestId('pair-shorts-toggle')).toHaveTextContent('8本をすべて見る');
    await expect(canvas.getByRole('heading', { level: 2, name: 'Shorts' })).toBeVisible();
  },
};

/** On a phone (HP-sp): the chips scroll sideways, the other views go under the row. */
export const PopulatedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The chips and the Shorts scroll out to the screen's edge, never past it.
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await expect(canvas.getByTestId('pair-filter-note')).toHaveTextContent(
      '横にスクロール。両方の配信がある企画は、両方に入ります。',
    );
    for (const link of [
      ...within(canvas.getByTestId('pair-filter')).getAllByRole('link'),
      ...within(canvas.getByTestId('pair-sort')).getAllByRole('link'),
      canvas.getByTestId('pair-more'),
    ]) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    await expect(
      canvas.getByTestId('pair-pov-kimo-fubuki').getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(36);
    await expect(canvas.getByTestId('pair-year-count-2019')).toBeVisible();
  },
};

/** Most watched first: the URL keeps the sort, and the filter links keep it too. */
export const SortedByViews: Story = {
  args: view(STREAMS, SUISEI_MIKO_PAIR, { sort: 'views' }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-sort-views')).toHaveAttribute('aria-current', 'true');
    const rows = within(canvas.getByTestId('pair-rows')).getAllByRole('listitem');
    await expect(rows[0]).toHaveAttribute('data-testid', 'pair-row-9yBLZKFKXyg');
    // The highlight is the same video as the first row (#448).
    await expect(canvas.getByTestId('pair-most-watched')).toHaveTextContent('アニマル');
    await expect(canvas.getByTestId('pair-filter-first')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?host=hoshimachi-suisei&sort=views',
    );
    await expect(canvas.getByTestId('pair-more')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?sort=views&page=2#pair-list',
    );
  },
};

/** Oldest first, on a phone: the first collab heads the list. */
export const OldestFirstOnAPhone: Story = {
  args: view(STREAMS, SUISEI_MIKO_PAIR, { sort: 'oldest' }),
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const rows = within(within(canvasElement).getByTestId('pair-rows')).getAllByRole('listitem');
    // Suisei isn't in it: Miko's view leads, the others under it.
    await expect(rows[0]).toHaveAttribute('data-testid', 'pair-row-u-RuvdaQU-Q');
  },
};

/**
 * The second page of Miko's filter: where it is, and the way back. A collab with her
 * view and Suisei's is under her filter with her view as the row.
 */
export const SecondPageOfAFilter: Story = {
  args: view(STREAMS, SUISEI_MIKO_PAIR, { host: 'second', page: 2 }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chosen = canvas.getByTestId('pair-filter-second');
    await expect(chosen).toHaveAttribute('aria-current', 'true');
    // Square, and a ✓ besides the accent (#522).
    await expect(getComputedStyle(chosen).borderRadius).toBe('0px');
    await expect(within(chosen).getByTestId('icon-check')).toBeVisible();
    await expect(
      within(canvas.getByTestId('pair-filter')).getAllByTestId('icon-check'),
    ).toHaveLength(1);
    await expect(canvas.getByTestId('pair-range')).toHaveTextContent('31〜60回目（168回中）');
    await expect(canvas.getByTestId('pair-previous')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?host=miko#pair-list',
    );
    await expect(canvas.getByTestId('pair-more').parentElement).toHaveTextContent('あと108回');
  },
};

/** The filter's first page: the shared collab shows Miko's own view. */
export const FilteredToThePartner: Story = {
  args: view(STREAMS, SUISEI_MIKO_PAIR, { host: 'second' }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-row-kimo-miko')).toHaveTextContent('さくらみこの配信');
    await expect(canvas.queryByTestId('pair-row-e4khfv6cZvQ')).toBeNull();
  },
};

/** Every Short (`?shorts=all`): they wrap, and the link shows fewer again. */
export const AllShorts: Story = {
  args: view(STREAMS, SUISEI_MIKO_PAIR, { allShorts: true }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      within(canvas.getByTestId('pair-shorts-list')).getAllByRole('listitem'),
    ).toHaveLength(8);
    await expect(canvas.getByTestId('pair-shorts-toggle')).toHaveTextContent('閉じる');
    await expect(canvas.getByTestId('pair-shorts-toggle')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko#pair-shorts',
    );
    // Sorting, filtering and paging keep the strip open (#448).
    await expect(canvas.getByTestId('pair-sort-views')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?sort=views&shorts=all',
    );
    await expect(canvas.getByTestId('pair-filter-second')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?host=miko&shorts=all',
    );
    await expect(canvas.getByTestId('pair-more')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?page=2&shorts=all#pair-list',
    );
  },
};

/** The same on a phone. */
export const AllShortsOnAPhone: Story = {
  ...AllShorts,
  globals: { viewport: { value: 'mobile1' } },
};

/** No view count known yet: no 「いちばん見られた回」, and a dash in the column. */
export const NoViewCounts: Story = {
  args: view(
    STREAMS.map((video) => ({ ...video, views: null })),
    SUISEI_MIKO_PAIR,
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('pair-most-watched')).toBeNull();
    await expect(canvas.getByTestId('pair-first-collab')).toBeVisible();
    // A dash to see, words to hear.
    await expect(canvas.getByTestId('pair-row-views-SM-kz6n2XGc')).toHaveTextContent(
      '—再生数は不明',
    );
  },
};

const MELA_MATSURI = people('achichi-mela', 'natsuiro-matsuri');
const MELA_MATSURI_PAIR: PairOfTalents = { first: 'achichi-mela', second: 'natsuiro-matsuri' };
const SMALL: PairStreamFact[] = [
  fact(
    '1uy7DghyDUo',
    '2026-12-03T11:00:00Z',
    'hyakuto-kyoko',
    '【コラボ】アソビ★まわり隊！と「ホロライブわちゃわちゃ学園祭」一緒に見よーーー！！！【百灯キョーコ/ホロライブ/アソビ★まわり隊！】',
    182,
    51_000,
  ),
  fact(
    'pg1r_50xWDs',
    '2026-12-02T11:00:00Z',
    'natsuiro-matsuri',
    '【言い訳キング】この中に言い訳がうまい人はいるのか！？【ホロライブ/夏色まつり】',
    55,
    88_000,
  ),
];

/**
 * Three collabs or fewer (HP-small-sp): the plain list, no sort, filter or highlights,
 * the first day in a sentence, and one year so no bars.
 */
export const SmallPair: Story = {
  args: {
    first: MELA_MATSURI.first,
    second: MELA_MATSURI.second,
    ...view(SMALL, MELA_MATSURI_PAIR, { host: 'second', sort: 'views' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('一緒に出た企画2回');
    await expect(canvas.getByTestId('pair-summary')).toHaveTextContent(
      '熱千めらと夏色まつりは、2026年12月に2回同じ企画に出ています。',
    );
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      /^動画は2本。動画は2026年12月4日まで取り込み済み。$/,
    );
    await expect(canvas.getByTestId('pair-first-day')).toHaveTextContent(
      'はじめて一緒に出たのは 2026年12月2日',
    );
    for (const hidden of [
      'pair-sort',
      'pair-filter',
      'pair-years',
      'pair-highlights',
      'pair-shorts',
    ]) {
      await expect(canvas.queryByTestId(hidden)).toBeNull();
    }
    const rows = within(canvas.getByTestId('pair-rows')).getAllByRole('listitem');
    await expect(rows).toHaveLength(2);
    await expect(rows[0]).toHaveTextContent('2026年12月3日・百灯キョーコの配信');
    await expect(canvas.getByTestId('pair-all-shown')).toHaveTextContent('これで全部です。');
  },
};

/** The same on a phone, as the design. */
export const SmallPairOnAPhone: Story = {
  ...SmallPair,
  globals: { viewport: { value: 'mobile1' } },
};

/** A small pair over two years: the bars, still no highlights. */
export const SmallPairOverYears: Story = {
  args: {
    first: MELA_MATSURI.first,
    second: MELA_MATSURI.second,
    ...view(
      [...SMALL, fact('old-one', '2024-05-02T11:00:00Z', 'achichi-mela', '春のコラボ', 90)],
      MELA_MATSURI_PAIR,
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-years')).toBeVisible();
    await expect(canvas.getByTestId('pair-year-count-2025')).toHaveTextContent('0');
    await expect(canvas.queryByTestId('pair-highlights')).toBeNull();
  },
};

/** Never in a stream together: what the design says, and both of their pages. */
export const Empty: Story = {
  args: view([], SUISEI_MIKO_PAIR),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // "None" only as far as the videos go: it says how far that is.
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      '取り込んだ動画には、2人が一緒に出た動画はありません',
    );
    await expect(canvas.getByTestId('pair-empty-imported')).toHaveTextContent(
      '動画は2026年12月4日まで取り込み済み。',
    );
    await expect(canvas.getByTestId('pair-empty-link-miko')).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
    await expect(canvas.queryByTestId('pair-count')).toBeNull();
    await expect(canvas.queryByTestId('pair-count-note')).toBeNull();
    await expect(canvas.queryByTestId('pair-years')).toBeNull();
  },
};

/** The same on a phone. */
export const EmptyOnAPhone: Story = {
  ...Empty,
  globals: { viewport: { value: 'mobile1' } },
};

/** The design's 【#マイクラ肝試し2026】 from three channels, and a Short: one collab (回). */
const SAME_EVENT: PairStreamFact[] = [SHORTS[0], DESIGNED[3], DESIGNED[4], DESIGNED[5]];

export const SameEventFromSeveralChannels: Story = {
  args: view(SAME_EVENT, SUISEI_MIKO_PAIR),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('一緒に出た企画1回');
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      '動画は4本（うち Shorts 1本）。同じ企画をそれぞれのチャンネルで配信したときは、1回と数えます。',
    );
    const rows = within(canvas.getByTestId('pair-rows')).getAllByRole('listitem');
    await expect(rows).toHaveLength(1);
    await expect(canvas.getByTestId('pair-row-povs-e4khfv6cZvQ')).toBeVisible();
    await expect(
      within(canvas.getByTestId('pair-shorts-list')).getAllByRole('listitem'),
    ).toHaveLength(1);
    await expect(canvas.queryByTestId('pair-shorts-toggle')).toBeNull();
  },
};

/** The same on a phone. */
export const SameEventFromSeveralChannelsOnAPhone: Story = {
  ...SameEventFromSeveralChannels,
  globals: { viewport: { value: 'mobile1' } },
};

/** Only Shorts together: no collab to count, so 0回, no years, no list; the Shorts. */
export const OnlyShorts: Story = {
  args: view([SHORTS[0]], SUISEI_MIKO_PAIR),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('一緒に出た企画0回');
    // No collab: no sentence.
    await expect(canvas.queryByTestId('pair-summary')).toBeNull();
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      '動画は1本（うち Shorts 1本）。',
    );
    await expect(canvas.queryByTestId('pair-years')).toBeNull();
    await expect(canvas.queryByTestId('pair-rows')).toBeNull();
    await expect(canvas.getByTestId('pair-shorts')).toBeVisible();
  },
};

/** The same on a phone. */
export const OnlyShortsOnAPhone: Story = {
  ...OnlyShorts,
  globals: { viewport: { value: 'mobile1' } },
};

const LONG_TITLE =
  '【#ホロライブ大運動会2026】全員集合！史上最長の耐久リレーで最後まで走り切るまで終われません！！！ありがとうございましたスペシャルエディション【ホロライブ/星街すいせい/さくらみこ】';

/** A very long title, and one that can't break, with no known length. */
export const LongTitle: Story = {
  args: view(
    [
      { ...DESIGNED[0], title: 'x'.repeat(120), durationMin: 0 },
      { ...DESIGNED[1], title: LONG_TITLE },
      ...DESIGNED.slice(2),
    ],
    SUISEI_MIKO_PAIR,
  ),
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getByTestId('pair-rows');
    await expect(rows.scrollWidth).toBeLessThanOrEqual(rows.clientWidth);
    await expect(within(rows).getByTestId('pair-row-SM-kz6n2XGc')).not.toHaveTextContent('分');
  },
};

/** The same on a phone: nothing leaves the page. */
export const LongTitleOnAPhone: Story = {
  ...LongTitle,
  globals: { viewport: { value: 'mobile1' } },
};

const MIKO_SUISEI = people('miko', 'hoshimachi-suisei');

/**
 * From さくらみこ's page: the same collabs with her first — her name, the gradient
 * from her colour, the way back to her, her filter first. The rows are the same as
 * from Suisei's page.
 */
export const FromThePartnersPage: Story = {
  args: {
    first: MIKO_SUISEI.first,
    second: MIKO_SUISEI.second,
    ...view(STREAMS, { first: 'miko', second: 'hoshimachi-suisei' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      'さくらみこ と 星街すいせい',
    );
    await expect(canvas.getByTestId('pair-back')).toHaveAttribute('href', '/ja/talents/miko');
    const filter = within(canvas.getByTestId('pair-filter')).getAllByRole('link');
    await expect(filter[1]).toHaveTextContent('さくらみこの配信168回');
    // The same rows as from Suisei's page (#448): a collab on both channels shows the
    // pair's video in code-unit order, Suisei's, with Miko's under it.
    await expect(canvas.getByTestId('pair-row-e4khfv6cZvQ')).toBeVisible();
    await expect(canvas.queryByTestId('pair-row-kimo-miko')).toBeNull();
    await expect(canvas.getByTestId('pair-row-povs-e4khfv6cZvQ')).toHaveTextContent('さくらみこ');
    // Whose stream it is, in their own name's colour, not in the first one's.
    await expect(canvas.getByTestId('pair-row-host-SM-kz6n2XGc')).toHaveStyle({
      color: MIKO_SUISEI.second.nameColor ?? '',
    });
  },
};

const FAR_APART = people('otonose-kanade', 'nerissa-ravencroft');

/**
 * Two very different colours, near white and a saturated blue: the background runs
 * from one's page colour to the other's, and each name is in its own colour.
 */
export const VeryDifferentColours: Story = {
  args: { first: FAR_APART.first, second: FAR_APART.second },
  play: async ({ canvasElement }) => {
    await expect(getComputedStyle(document.documentElement, '::before').backgroundImage).toContain(
      'linear-gradient',
    );
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId(`pair-name-${FAR_APART.second.id}`)).toHaveStyle({
      color: FAR_APART.second.nameColor,
    });
  },
};

/** The same on a phone. */
export const VeryDifferentColoursOnAPhone: Story = {
  ...VeryDifferentColours,
  globals: { viewport: { value: 'mobile1' } },
};

const ENGLISH = people('hoshimachi-suisei', 'miko', 'en');
const IN_ENGLISH = {
  first: ENGLISH.first,
  second: ENGLISH.second,
  labels: en.talent.pair,
  breadcrumbLabel: en.nav.breadcrumb,
  summaryLabels: en.summary.pair,
  locale: 'en',
} satisfies Partial<TalentPairProps>;

export const English: Story = {
  args: { ...view(STREAMS, SUISEI_MIKO_PAIR, {}, 'en'), ...IN_ENGLISH },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Hoshimachi Suisei and Sakura Miko',
    );
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('Collabs together338');
    await expect(canvas.getByTestId('pair-summary')).toHaveTextContent(
      'Hoshimachi Suisei and Sakura Miko were in 338 collabs together from July 2019 to November 2026. The most in one year was 100 in 2024.',
    );
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      '350 videos in all (8 Shorts among them). One event streamed from several channels counts once. Videos imported',
    );
    await expect(canvas.getByTestId('pair-most-watched')).toHaveTextContent('17.2M views');
    await expect(canvas.getByTestId('pair-row-host-cNL9fTlnW38')).toHaveTextContent(
      "Tokoyami Towa's stream",
    );
  },
};

/** In English, one video, a Short: the note uses the singular, "1 video" and "1 Short". */
export const OnlyShortsInEnglish: Story = {
  args: { ...view([SHORTS[0]], SUISEI_MIKO_PAIR, {}, 'en'), ...IN_ENGLISH },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('Collabs together0');
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      '1 video in all (1 Short among them).',
    );
  },
};

/** In English on a phone, one event from three channels and a Short: "4 videos". */
export const SameEventInEnglishOnAPhone: Story = {
  args: { ...view(SAME_EVENT, SUISEI_MIKO_PAIR, {}, 'en'), ...IN_ENGLISH },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('pair-count-note')).toHaveTextContent(
      '4 videos in all (1 Short among them).',
    );
  },
};

const FUWAMOCO: PairOfTalents = { first: 'mococo-abyssgard', second: 'fuwawa-abyssgard' };
/** Mostly the shared channel's videos, which are saved under Fuwawa, and one elsewhere. */
const FUWAMOCO_STREAMS: PairStreamFact[] = [
  ...Array.from({ length: 5 }, (_, i) =>
    fact(
      `fuwamoco-${i}`,
      `2026-0${i + 1}-10T12:00:00Z`,
      'fuwawa-abyssgard',
      `【FUWAMOCO MORNING】episode ${i + 1}`,
      40,
      90_000 + i,
    ),
  ),
  fact(
    'advent',
    '2025-11-02T12:00:00Z',
    'nerissa-ravencroft',
    '【#holoAdvent】offcollab',
    120,
    5_000,
  ),
];

/** The two who share a channel (#532): it is both of theirs, so no single name is on it. */
export const SharedChannel: Story = {
  args: {
    ...people(FUWAMOCO.first, FUWAMOCO.second),
    ...view(FUWAMOCO_STREAMS, FUWAMOCO),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const filter = within(canvas.getByTestId('pair-filter')).getAllByRole('link');
    await expect(filter.map((chip) => chip.textContent)).toEqual([
      'すべて6回',
      '2人のチャンネル5回',
      'ほかの人の配信1回',
    ]);
    await expect(canvas.getByTestId('pair-row-host-fuwamoco-0')).toHaveTextContent(
      '2人のチャンネル',
    );
    await expect(canvas.queryByText('フワワ・アビスガードの配信')).toBeNull();
  },
};

export const SharedChannelEnglishPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    ...people(FUWAMOCO.first, FUWAMOCO.second, 'en'),
    ...view(FUWAMOCO_STREAMS, FUWAMOCO, {}, 'en'),
    labels: en.talent.pair,
    summaryLabels: en.summary.pair,
    locale: 'en',
  },
};
