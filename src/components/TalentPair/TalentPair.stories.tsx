import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { buildPairSummary } from '@/domain/talent/pair-summary';
import {
  PAIR_PAGE_SIZE,
  type PairHost,
  type TalentPair as PairOfTalents,
  type PairStreamFact,
  pairHostOf,
  pairPageCount,
} from '@/domain/talent/talent-pair';
import { pairNameColors, pairTheme } from '@/domain/talent/talent-theme';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';

import { TalentPair, type TalentPairPerson, type TalentPairProps } from './TalentPair';

/** Two people of the roster, in the URL's order (whose page you came from first). */
function people(first: string, second: string, locale: Locale = 'ja') {
  const talentOf = (id: string) => {
    const talent = TALENTS.find((t) => t.id === id);
    if (!talent) throw new Error(`${id} isn't in the roster`);
    return talent;
  };
  const [a, b] = [talentOf(first), talentOf(second)];
  const theme = pairTheme(a.color, b.color);
  const names = pairNameColors(theme, a.color, b.color);
  const person = (talent: typeof a, nameColor: string | null): TalentPairPerson => ({
    id: talent.id,
    name: localizedTalentName(talent, locale),
    color: talent.color,
    nameColor,
    picture: TALENT_PICTURES.find((p) => p.talentId === talent.id),
  });
  return {
    first: person(a, names.first),
    second: person(b, names.second),
    theme,
  };
}

const SUISEI_MIKO = people('hoshimachi-suisei', 'miko');

const SUISEI_MIKO_PAIR: PairOfTalents = { first: 'hoshimachi-suisei', second: 'miko' };

/** A stream the two were both in, with what the list shows. */
interface PairStream extends PairStreamFact {
  title: string;
  durationMin: number;
}

/** The design's six, with pictures that exist: the newest. */
const DESIGNED: PairStream[] = [
  [
    'qz2vIm2XK5A',
    '2026-10-20T11:00:00Z',
    'hoshimachi-suisei',
    '【#miComet】ふたりでマイクラ夏祭りの続き',
    134,
  ],
  ['5A_RqpENxvg', '2026-09-02T12:00:00Z', 'miko', '【みこめっと】久しぶりのオフコラボ雑談', 98],
  ['X9zw0QF12Kc', '2026-07-12T05:00:00Z', 'fubuki', 'ホロライブ 夏の運動会 2026', 242],
  [
    'row-4',
    '2026-05-30T12:00:00Z',
    'hoshimachi-suisei',
    '【#miComet】クイズで勝負！負けたら罰ゲーム',
    111,
  ],
  ['row-5', '2026-03-22T13:00:00Z', 'miko', 'すいちゃん誕生日おめでとう配信にゲスト出演', 58],
  ['row-6', '2026-01-03T10:00:00Z', 'fubuki', '新春 ホロライブ かくし芸大会', 200],
].map(([id, startedAt, hostId, title, durationMin]) => ({
  id: id as string,
  startedAt: startedAt as string,
  hostId: hostId as string,
  title: title as string,
  durationMin: durationMin as number,
  tags: [],
}));

/** How many more each year: 640 in all from 2019, as on the talent page. */
const MORE_BY_YEAR = [
  [2019, 30],
  [2020, 62],
  [2021, 100],
  [2022, 84],
  [2023, 90],
  [2024, 96],
  [2025, 88],
  [2026, 84],
] as const;
const HOSTS = ['hoshimachi-suisei', 'miko', 'miko', 'hoshimachi-suisei', 'miko', 'fubuki'];

/** Every stream of the stories, newest first: the numbers all come from these. */
const STREAMS: PairStream[] = [
  ...DESIGNED,
  ...MORE_BY_YEAR.flatMap(([year, count]) => {
    // Spread over the year, from March (from January in 2026, up to just before the
    // newest designed one).
    const now = year === 2026;
    const last = now ? Date.UTC(year, 9, 19, 12) : Date.UTC(year, 11, 28, 12);
    const firstOf = Date.UTC(year, now ? 0 : 2, now ? 1 : 10, 12);
    return Array.from({ length: count }, (_, i) => ({
      id: `${year}-${i}`,
      startedAt: new Date(last - Math.round(((last - firstOf) * i) / count)).toISOString(),
      hostId: HOSTS[(year + i) % HOSTS.length],
      title: `【#miComet】${year}年の配信 その${count - i}`,
      durationMin: 45 + ((year + i * 37) % 150),
      tags: [],
    }));
  }).sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
];

/** What the page gets for these streams, this pair, filter and page. */
function view(
  streams: readonly PairStream[],
  pair: PairOfTalents,
  host: PairHost | null = null,
  page = 1,
): Pick<TalentPairProps, 'summary' | 'host' | 'filteredCount' | 'page' | 'totalPages' | 'rows'> {
  const filtered = streams.filter(
    (stream) => host === null || pairHostOf(stream.hostId, pair) === host,
  );
  return {
    summary: buildPairSummary(streams, pair),
    host,
    filteredCount: filtered.length,
    page,
    totalPages: pairPageCount(filtered.length),
    rows: filtered
      .slice((page - 1) * PAIR_PAGE_SIZE, page * PAIR_PAGE_SIZE)
      .map(({ hostId, ...row }) => ({ ...row, host: pairHostOf(hostId, pair) })),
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
    importedThrough: '2026-10-25T10:00:00Z',
    labels: ja.talent.pair,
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
 * The design (P-pc): the count, the years, the filters and the first page. Every one
 * of these videos is its own collab, so the count (回) and the videos (本) agree.
 */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      '星街すいせい と さくらみこ',
    );
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('一緒に出た企画640回');
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      '同じ企画を別々のチャンネルで配信したものは1回に数えています。動画は640本です。',
    );
    await expect(canvas.getByText(/2019年3月から2026年10月まで。/)).toBeVisible();
    const filter = within(canvas.getByTestId('pair-filter')).getAllByRole('link');
    await expect(filter.map((chip) => chip.textContent)).toEqual([
      'すべて640',
      '星街すいせいの配信213',
      'さくらみこの配信318',
      'ほかの人の配信109',
    ]);
    await expect(filter[0]).toHaveAttribute('aria-current', 'page');
    await expect(filter[2]).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?host=miko',
    );
    await expect(canvas.getByTestId('pair-row-qz2vIm2XK5A')).toHaveTextContent(
      '2026年10月20日・星街すいせいの配信【#miComet】ふたりでマイクラ夏祭りの続き',
    );
    await expect(canvas.getByTestId('pair-more')).toHaveTextContent('もっと見る（610本）');
    await expect(canvas.getByTestId('pair-more')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?page=2#pair-list',
    );
    await expect(canvas.getByTestId('pair-back')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei',
    );
    // The last year is in the accent colour; the years are read out as a list.
    await expect(canvas.getByTestId('pair-year-2026').className).toContain('bg-accent');
    await expect(canvas.getByText('2021年 100回')).toBeInTheDocument();
  },
};

/** On a phone (P-sp): the names on two lines, the length under the title. */
export const PopulatedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = canvas.getByTestId('talent-pair');
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
    for (const chip of within(canvas.getByTestId('pair-filter')).getAllByRole('link')) {
      await expect(chip.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    await expect(
      canvas.getByTestId('pair-more').getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(44);
  },
};

/** The second page of one filter: where it is, and the way back. */
export const SecondPageOfAFilter: Story = {
  args: view(STREAMS, SUISEI_MIKO_PAIR, 'second', 2),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-filter-second')).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByTestId('pair-range')).toHaveTextContent('31〜60本目（318本中）');
    await expect(canvas.getByTestId('pair-previous')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?host=miko#pair-list',
    );
    await expect(canvas.getByTestId('pair-more')).toHaveTextContent('もっと見る（258本）');
  },
};

/** One stream, on someone else's channel: one year, one filter, no more to show. */
export const OneItem: Story = {
  args: view([DESIGNED[2]], SUISEI_MIKO_PAIR),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('1回');
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      /動画は1本です。2026年7月。/,
    );
    await expect(within(canvas.getByTestId('pair-filter')).getAllByRole('link')).toHaveLength(2);
    await expect(canvas.queryByTestId('pair-more')).toBeNull();
    await expect(within(canvas.getByTestId('pair-rows')).getAllByRole('listitem')).toHaveLength(1);
  },
};

/** The same on a phone: one year, so one label under its bar. */
export const OneItemOnAPhone: Story = {
  ...OneItem,
  globals: { viewport: { value: 'mobile1' } },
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
      '動画は2026年10月25日まで取り込み済みです。',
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

/**
 * One event from three channels (2026-10-01 【#マイクラ肝試し2026】, #426), and a Short:
 * one collab (回), four videos (本). Fubuki started an hour early; the shared hashtag
 * joins her view. The list still has a row per video.
 */
const SAME_EVENT: PairStream[] = [
  {
    id: 'short-1',
    startedAt: '2026-10-03T03:00:00Z',
    hostId: 'miko',
    title: 'みこめっとで肝試し、ここが一番怖かった #shorts',
    durationMin: 1,
    tags: [],
  },
  {
    id: 'e4khfv6cZvQ',
    startedAt: '2026-10-01T12:59:29Z',
    hostId: 'hoshimachi-suisei',
    title: '【#マイクラ肝試し2026】みんなで怯えにいく【星街すいせい / #フブみこめっとさん】',
    durationMin: 145,
    tags: [],
  },
  {
    id: 'kimo-miko',
    startedAt: '2026-10-01T12:59:00Z',
    hostId: 'miko',
    title: '【#マイクラ肝試し2026】今年も３人で肝試しにいくにぇ！！👻【さくらみこ】',
    durationMin: 146,
    tags: [],
  },
  {
    id: 'kimo-fubuki',
    startedAt: '2026-10-01T11:59:00Z',
    hostId: 'fubuki',
    title: '【＃マイクラ肝試し2026】今年のふぶみこめっとさんは大冒険ー★【白上フブキ】',
    durationMin: 204,
    tags: [],
  },
];

export const SameEventFromSeveralChannels: Story = {
  args: view(SAME_EVENT, SUISEI_MIKO_PAIR),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('一緒に出た企画1回');
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      '同じ企画を別々のチャンネルで配信したものは1回に数えています。動画は4本で、そのうちショート1本は回数に入れていません。',
    );
    await expect(canvas.getByText('2026年 1回')).toBeInTheDocument();
    await expect(within(canvas.getByTestId('pair-rows')).getAllByRole('listitem')).toHaveLength(4);
    await expect(canvas.getByTestId('pair-filter-all')).toHaveTextContent('すべて4');
  },
};

/** The same on a phone. */
export const SameEventFromSeveralChannelsOnAPhone: Story = {
  ...SameEventFromSeveralChannels,
  globals: { viewport: { value: 'mobile1' } },
};

/** Only Shorts together: no collab to count, so 0回 and no years, but the videos are listed. */
export const OnlyShorts: Story = {
  args: view([SAME_EVENT[0]], SUISEI_MIKO_PAIR),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('一緒に出た企画0回');
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      '動画は1本で、そのうちショート1本は回数に入れていません。',
    );
    await expect(canvas.queryByTestId('pair-years')).toBeNull();
    await expect(within(canvas.getByTestId('pair-rows')).getAllByRole('listitem')).toHaveLength(1);
  },
};

/** The same on a phone. */
export const OnlyShortsOnAPhone: Story = {
  ...OnlyShorts,
  globals: { viewport: { value: 'mobile1' } },
};

/** The same on a phone. */
export const EmptyOnAPhone: Story = {
  ...Empty,
  globals: { viewport: { value: 'mobile1' } },
};

const LONG_TITLE =
  '【#ホロライブ大運動会2026】全員集合！史上最長の耐久リレーで最後まで走り切るまで終われません！！！ありがとうございましたスペシャルエディション【ホロライブ/星街すいせい/さくらみこ】';
const LONG_STREAMS: PairStream[] = [
  { ...DESIGNED[0], title: 'x'.repeat(120), durationMin: 0 },
  { ...DESIGNED[2], title: LONG_TITLE },
];

/** A very long title, and one that can't break, with no known length. */
export const LongTitle: Story = {
  args: view(LONG_STREAMS, SUISEI_MIKO_PAIR),
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getByTestId('pair-rows');
    await expect(rows.scrollWidth).toBeLessThanOrEqual(rows.clientWidth);
    await expect(within(rows).getByTestId('pair-row-qz2vIm2XK5A')).not.toHaveTextContent('分');
  },
};

/** The same on a phone: nothing leaves the page. */
export const LongTitleOnAPhone: Story = {
  ...LongTitle,
  globals: { viewport: { value: 'mobile1' } },
};

const MIKO_SUISEI = people('miko', 'hoshimachi-suisei');

/**
 * From さくらみこ's page: the same streams with her first — her name, the gradient
 * from her colour, the way back to her, her filter first.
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
    await expect(filter[1]).toHaveTextContent('さくらみこの配信318');
    await expect(canvas.getByTestId('pair-more')).toHaveAttribute(
      'href',
      '/ja/talents/miko/with/hoshimachi-suisei?page=2#pair-list',
    );
    // Whose stream it is, in their own name's colour, not in the first one's.
    await expect(canvas.getByTestId('pair-row-host-qz2vIm2XK5A')).toHaveStyle({
      color: MIKO_SUISEI.second.nameColor ?? '',
    });
    await expect(canvas.getByTestId('pair-row-host-5A_RqpENxvg')).toHaveStyle({
      color: MIKO_SUISEI.first.nameColor ?? '',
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

export const English: Story = {
  args: {
    first: ENGLISH.first,
    second: ENGLISH.second,
    labels: en.talent.pair,
    locale: 'en',
  } satisfies Partial<TalentPairProps>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Hoshimachi Suisei and Sakura Miko',
    );
    await expect(canvas.getByTestId('pair-more')).toHaveTextContent('Show more (610)');
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('Collabs together640');
    await expect(
      canvas.getByText(/From March 2019 to October 2026\. Videos imported/),
    ).toBeVisible();
  },
};

/** In English, one video, a Short: the note uses the singular, "1 video" and "1 Short". */
export const OnlyShortsInEnglish: Story = {
  args: {
    ...view([SAME_EVENT[0]], SUISEI_MIKO_PAIR),
    first: ENGLISH.first,
    second: ENGLISH.second,
    labels: en.talent.pair,
    locale: 'en',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('Collabs together0');
    await expect(canvas.getByTestId('pair-count-note')).toHaveTextContent(
      'One event streamed from several channels counts once. 1 video in all; 1 Short not counted.',
    );
  },
};

/** In English on a phone, one event from three channels and a Short: "4 videos". */
export const SameEventInEnglishOnAPhone: Story = {
  args: {
    ...view(SAME_EVENT, SUISEI_MIKO_PAIR),
    first: ENGLISH.first,
    second: ENGLISH.second,
    labels: en.talent.pair,
    locale: 'en',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('pair-count-note')).toHaveTextContent(
      '4 videos in all; 1 Short not counted.',
    );
  },
};
