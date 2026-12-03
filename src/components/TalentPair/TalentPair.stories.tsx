import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { buildPairSummary, canonicalPair, type PairStreamFact } from '@/domain/talent/talent-pair';
import { pairTheme } from '@/domain/talent/talent-theme';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';

import {
  TalentPair,
  type TalentPairPerson,
  type TalentPairProps,
  type TalentPairRow,
} from './TalentPair';

/** Two people of the roster, in the URL's order, as the page builds them. */
function people(one: string, other: string, locale: Locale = 'ja') {
  const { first, second } = canonicalPair(one, other);
  const talentOf = (id: string) => {
    const talent = TALENTS.find((t) => t.id === id);
    if (!talent) throw new Error(`${id} isn't in the roster`);
    return talent;
  };
  const [a, b] = [talentOf(first), talentOf(second)];
  const theme = pairTheme(a.color, b.color);
  const person = (talent: typeof a, nameColor: string | undefined): TalentPairPerson => ({
    id: talent.id,
    name: localizedTalentName(talent, locale),
    color: talent.color,
    nameColor: nameColor ?? talent.color,
    picture: TALENT_PICTURES.find((p) => p.talentId === talent.id),
  });
  return {
    first: person(a, theme?.firstAccent),
    second: person(b, theme?.secondAccent),
    theme,
  };
}

const SUISEI_MIKO = people('hoshimachi-suisei', 'miko');

/** The design's six, with pictures that exist. */
const ROWS: TalentPairRow[] = [
  ['qz2vIm2XK5A', '2026-10-20T11:00:00Z', 'first', '【#miComet】ふたりでマイクラ夏祭りの続き', 134],
  ['5A_RqpENxvg', '2026-09-02T12:00:00Z', 'second', '【みこめっと】久しぶりのオフコラボ雑談', 98],
  ['X9zw0QF12Kc', '2026-07-12T05:00:00Z', 'others', 'ホロライブ 夏の運動会 2026', 242],
  ['row-4', '2026-05-30T12:00:00Z', 'first', '【#miComet】クイズで勝負！負けたら罰ゲーム', 111],
  ['row-5', '2026-03-22T13:00:00Z', 'second', 'すいちゃん誕生日おめでとう配信にゲスト出演', 58],
  ['row-6', '2026-01-03T10:00:00Z', 'others', '新春 ホロライブ かくし芸大会', 200],
].map(([id, startedAt, host, title, durationMin]) => ({
  id: id as string,
  startedAt: startedAt as string,
  host: host as TalentPairRow['host'],
  title: title as string,
  durationMin: durationMin as number,
}));

/** 640 streams over 2019–2026, as on the talent page. */
const SUMMARY = {
  total: 640,
  byHost: { first: 231, second: 264, others: 145 },
  years: [
    [2019, 30],
    [2020, 62],
    [2021, 100],
    [2022, 84],
    [2023, 70],
    [2024, 76],
    [2025, 58],
    [2026, 60],
  ].map(([year, count]) => ({ year, count })),
  firstAt: '2019-03-10T12:00:00Z',
  lastAt: '2026-10-20T11:00:00Z',
};

const meta = {
  title: 'Talent/TalentPair',
  component: TalentPair,
  parameters: { layout: 'fullscreen' },
  args: {
    first: SUISEI_MIKO.first,
    second: SUISEI_MIKO.second,
    summary: SUMMARY,
    importedThrough: '2026-10-25T10:00:00Z',
    host: null,
    filteredCount: 640,
    page: 1,
    totalPages: 22,
    rows: ROWS,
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

/** The design (P-pc): the count, the years, the filters and the first page. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent(
      '星街すいせいとさくらみこ',
    );
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('同じ配信に出ていた回数640回');
    await expect(canvas.getByText(/2019年3月から2026年10月まで。/)).toBeVisible();
    const filter = within(canvas.getByTestId('pair-filter')).getAllByRole('link');
    await expect(filter.map((chip) => chip.textContent)).toEqual([
      'すべて640',
      '星街すいせいの配信231',
      'さくらみこの配信264',
      'ほかの人の配信145',
    ]);
    await expect(filter[0]).toHaveAttribute('aria-current', 'page');
    await expect(filter[2]).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?host=miko',
    );
    await expect(canvas.getByTestId('pair-row-qz2vIm2XK5A')).toHaveTextContent(
      '2026年10月20日・星街すいせいの配信【#miComet】ふたりでマイクラ夏祭りの続き',
    );
    await expect(canvas.getByTestId('pair-more')).toHaveTextContent('もっと見る（634本）');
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
    await expect(canvas.getByText('2021年 100本')).toBeInTheDocument();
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
  args: {
    host: 'second',
    filteredCount: 264,
    page: 2,
    totalPages: 9,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-filter-second')).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByTestId('pair-range')).toHaveTextContent('31〜36本目（264本中）');
    await expect(canvas.getByTestId('pair-previous')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko?host=miko#pair-list',
    );
    await expect(canvas.getByTestId('pair-more')).toHaveTextContent('もっと見る（228本）');
  },
};

const ONE: PairStreamFact[] = [
  { id: 'X9zw0QF12Kc', hostId: 'fubuki', startedAt: '2026-07-12T05:00:00Z' },
];

/** One stream, on someone else's channel: one year, one filter, no more to show. */
export const OneItem: Story = {
  args: {
    summary: buildPairSummary(ONE, canonicalPair('hoshimachi-suisei', 'miko')),
    filteredCount: 1,
    totalPages: 1,
    rows: [ROWS[2]],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pair-count')).toHaveTextContent('1回');
    await expect(canvas.getByText(/^2026年7月。/)).toBeVisible();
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
  args: {
    summary: buildPairSummary([], canonicalPair('hoshimachi-suisei', 'miko')),
    filteredCount: 0,
    totalPages: 1,
    rows: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      '2人が一緒に出た配信はまだありません',
    );
    await expect(canvas.getByTestId('pair-empty-link-miko')).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
    await expect(canvas.queryByTestId('pair-count')).toBeNull();
    await expect(canvas.queryByTestId('pair-years')).toBeNull();
  },
};

/** The same on a phone. */
export const EmptyOnAPhone: Story = {
  ...Empty,
  globals: { viewport: { value: 'mobile1' } },
};

const LONG_TITLE =
  '【#ホロライブ大運動会2026】全員集合！史上最長の耐久リレーで最後まで走り切るまで終われません！！！ありがとうございましたスペシャルエディション【ホロライブ/星街すいせい/さくらみこ】';
const LONG_ROWS: TalentPairRow[] = [
  { ...ROWS[2], title: LONG_TITLE },
  { ...ROWS[0], title: 'x'.repeat(120), durationMin: 0 },
];

/** A very long title, and one that can't break, with no known length. */
export const LongTitle: Story = {
  args: { rows: LONG_ROWS },
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getByTestId('pair-rows');
    await expect(rows.scrollWidth).toBeLessThanOrEqual(rows.clientWidth);
    await expect(within(rows).getAllByRole('listitem')[1]).not.toHaveTextContent('分');
  },
};

/** The same on a phone: nothing leaves the page. */
export const LongTitleOnAPhone: Story = {
  ...LongTitle,
  globals: { viewport: { value: 'mobile1' } },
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
      'Hoshimachi SuiseiandSakura Miko',
    );
    await expect(canvas.getByTestId('pair-more')).toHaveTextContent('Show more (634)');
    await expect(
      canvas.getByText(/From March 2019 to October 2026\. Videos imported/),
    ).toBeVisible();
  },
};
