import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TALENTS } from '@/data/hololive';
import type { GrowthPoint } from '@/domain/talent/growth';
import { talentTheme } from '@/domain/talent/talent-theme';
import { buildViewGains } from '@/domain/talent/weekly-views';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentViews } from './TalentViews';

const SUISEI = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei')?.color ?? '';

/** Daily totals from `start`, gaining `perDay(i)` views on day `i`. */
const series = (start: string, days: number, perDay: (day: number) => number): GrowthPoint[] => {
  const base = Date.parse(`${start}T00:00:00Z`);
  let views = 1_500_000_000;
  return Array.from({ length: days + 1 }, (_, i) => {
    if (i > 0) views += perDay(i);
    return {
      date: new Date(base + i * 86_400_000).toISOString().slice(0, 10),
      views,
      likes: null,
      comments: null,
      viewVelocity: null,
    };
  });
};

/** About 4,977万 over 90 days, a little uneven from week to week. */
const ninetyDays = series('2026-09-03', 90, (day) => 480_000 + ((day * 7919) % 11) * 12_000);

/**
 * Like production on 2026-12-04: 90 days from 9月5日, with no reading from 10月25日 to
 * 11月29日, when the scheduled sweep did not run.
 */
const productionGap = series(
  '2026-09-05',
  90,
  (day) => 600_000 + ((day * 7919) % 13) * 15_000,
).filter((point) => point.date < '2026-10-25' || point.date > '2026-11-29');

const topVideos = [
  { id: 'bibi', title: 'ビビデバ / 星街すいせい(official)', viewCount: 188_660_000 },
  { id: 'phony', title: 'フォニイ / 星街すいせい(Cover)', viewCount: 67_280_000 },
  { id: 'stellar', title: 'Stellar Stellar / 星街すいせい(official)', viewCount: 57_150_000 },
  { id: 'soiree', title: 'ソワレ / 星街すいせい(official)', viewCount: 36_380_000 },
  { id: 'king', title: 'KING / 星街すいせい(Cover)', viewCount: 34_780_000 },
];

const bars = (canvasElement: HTMLElement) => [
  ...canvasElement.querySelectorAll<HTMLElement>('[data-kind]'),
];

const meta = {
  title: 'Talent/TalentViews',
  component: TalentViews,
  parameters: { layout: 'fullscreen' },
  args: {
    gains: buildViewGains(ninetyDays),
    videoCount: 1_144,
    topVideos,
    pendingReason: '',
    locale: 'ja',
    labels: ja.talent.views,
  },
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme(SUISEI)}>
        <div className="max-w-[760px] p-4 md:p-10">
          <Story />
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentViews>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * 90 days with every reading: the 6 days before the oldest whole week are a narrower
 * bar of their own, so the 13 bars add up to the headline (#432).
 */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-views-total')).toHaveTextContent(/^\+\d[\d,.]*万回$/);
    await expect(
      canvas.getByText(
        'この90日（2026年9月3日〜2026年12月2日）に増えた再生数。自分のチャンネルの1,144本の合計です。下の棒をすべて足すと、この数になります。',
      ),
    ).toBeVisible();
    const all = bars(canvasElement);
    await expect(all).toHaveLength(13);
    await expect(all[0]).toHaveAttribute('data-kind', 'lead');
    await expect(all[0].style.flex).toMatch(/^6 1 0/);
    await expect(canvas.getByRole('img')).toHaveAccessibleName(
      /^増えた再生数の棒グラフ。9月4日〜9月9日 [\d.]+万回、9月16日までの週 .*12月2日までの週 \d/,
    );
    const rows = within(canvas.getByTestId('talent-top-videos')).getAllByRole('listitem');
    await expect(rows).toHaveLength(5);
    await expect(rows[0]).toHaveTextContent('1ビビデバ / 星街すいせい(official)1.88億回');
    await expect(within(rows[0]).getByRole('link')).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=bibi',
    );
    await expect(canvas.queryByTestId('talent-top-videos-more')).toBeNull();
    await expect(canvas.getByTestId('talent-views-peak')).toHaveTextContent(/までの週/);
  },
};

/**
 * Only 2 days before the oldest whole week: their bar is too narrow for a number above
 * it on a PC, so it has none, and the next bar's number has room.
 */
export const NarrowFirstDays: Story = {
  args: {
    gains: buildViewGains(series('2026-09-07', 86, (day) => 480_000 + (day % 5) * 20_000)),
  },
  play: async ({ canvasElement }) => {
    const all = bars(canvasElement);
    await expect(all[0]).toHaveAttribute('data-kind', 'lead');
    await expect(all[0].style.flex).toMatch(/^2 1 0/);
    await expect(all[0]).toBeEmptyDOMElement();
    await expect(all[1]).not.toBeEmptyDOMElement();
  },
};

/**
 * The production case (#432): six weeks without a reading are one striped bar as wide as
 * six weeks and as tall as their weekly average, with their total and why above it. The
 * headline is still the whole 90 days, and the bars still add up to it.
 */
export const WeeksWithNoRecord: Story = {
  args: { gains: buildViewGains(productionGap) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const gains = buildViewGains(productionGap);
    await expect(gains?.addsUp).toBe(true);
    const all = bars(canvasElement);
    await expect(all.map((bar) => bar.dataset.kind)).toEqual([
      'lead',
      'week',
      'week',
      'week',
      'week',
      'week',
      'week',
      'gap',
    ]);
    await expect(all[7].style.flex).toMatch(/^42 1 0/);
    const gap = canvas.getByTestId('talent-views-gap');
    await expect(gap).toHaveTextContent('10月24日〜12月4日の6週');
    await expect(gap).toHaveTextContent('記録が欠けていて、週ごとの内訳は分かりません。');
    await expect(gap).toHaveTextContent(/高さは6週の平均（1週あたり約[\d.]+万回）。/);
    await expect(canvas.getByRole('img')).toHaveAccessibleName(
      /10月23日までの週 [\d.]+万回、10月24日〜12月4日の6週 合わせて[\d,.]+万回（週ごとの記録なし）$/,
    );
    // The striped bar's words replace the note.
    await expect(canvas.queryByTestId('talent-views-gap-note')).toBeNull();
  },
};

/**
 * No reading from 10月17日 to 10月24日: the week ending 10月21日 has no count within 3
 * days, so it and the week after are one striped bar, too narrow for words above it. A
 * note says what it is.
 */
export const OneWeekWithNoRecord: Story = {
  args: {
    gains: buildViewGains(
      ninetyDays.filter((point) => point.date < '2026-10-17' || point.date > '2026-10-24'),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(bars(canvasElement).filter((bar) => bar.dataset.kind === 'gap')).toHaveLength(1);
    await expect(canvas.queryByTestId('talent-views-gap')).toBeNull();
    await expect(canvas.getByTestId('talent-views-gap-note')).toHaveTextContent(
      ja.talent.views.gapNote,
    );
  },
};

export const English: Story = {
  args: { locale: 'en', labels: en.talent.views, gains: buildViewGains(productionGap) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-views-total')).toHaveTextContent(/^\+\d[\d.]*M views$/);
    await expect(canvas.getByTestId('talent-views-gap')).toHaveTextContent(
      'Oct 24 to Dec 4 (6 weeks)',
    );
    await expect(canvas.getAllByRole('listitem')[0]).toHaveTextContent('188M views');
  },
};

/** Why there are no bars yet (#427): what a gain needs, and the one day the chart has. */
const NO_READINGS =
  '増えた数は、2つの日の再生数の差で出します。2日分の再生数がそろうと、ここに週ごとの棒が表示されます（デビューは2026年9月24日）。';
const ONE_READING =
  '増えた数は、2つの日の再生数の差で出します。いまこの図で見られる再生数は2026年12月4日の分だけなので、2日分そろうと、ここに週ごとの棒が表示されます（デビューは2026年9月24日）。';

/** No view history and no counted videos yet: the reason, no number, no bars, no list. */
export const Empty: Story = {
  args: { gains: null, videoCount: 0, topVideos: [], pendingReason: NO_READINGS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = canvas.getByTestId('talent-views-empty');
    await expect(empty).toHaveTextContent(ja.talent.views.pendingHeading);
    await expect(empty).toHaveTextContent(NO_READINGS);
    await expect(canvas.queryByTestId('talent-views-total')).toBeNull();
    await expect(canvas.queryByRole('img')).toBeNull();
    await expect(canvas.queryByTestId('talent-top-videos')).toBeNull();
  },
};

/**
 * A new talent (#427): counts are known, but there is only one day of history. No
 * number; why, and since when; still the list.
 */
export const NoHistoryWithVideos: Story = {
  args: {
    gains: buildViewGains(series('2026-12-04', 0, () => 0)),
    pendingReason: ONE_READING,
    topVideos: [
      {
        id: 'a1',
        title: '【アソビ大全】「ドパマンダー」の熱千めら VS「PONヤギ」の鈴鳴つづり【ホロライブ】',
        viewCount: 377_000,
      },
      { id: 'a2', title: '楽曲オタクの歌枠なのじゃ！【ホロライブ/熱千めら】', viewCount: 340_000 },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-views-empty')).toHaveTextContent(ONE_READING);
    await expect(canvas.getByTestId('talent-top-videos')).toBeVisible();
  },
};

/** Four days of history: a single short bar, read with its real first and last day. */
export const OneWeekOnly: Story = {
  args: {
    gains: buildViewGains(series('2026-11-28', 4, () => 31_000)),
    videoCount: 3,
    topVideos: topVideos.slice(0, 2),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-views-total')).toHaveTextContent('+12.4万回');
    await expect(bars(canvasElement)).toHaveLength(1);
    await expect(canvas.getByRole('img')).toHaveAccessibleName(
      '増えた再生数の棒グラフ。11月29日〜12月2日 12.4万回',
    );
    // Not a whole week, and nothing to compare it with: no 「いちばん増えたのは」.
    await expect(canvas.queryByTestId('talent-views-peak')).toBeNull();
  },
};

/** Views counted, but none gained: `0`, without a plus, like the summary. */
export const NoGain: Story = {
  args: { gains: buildViewGains(series('2026-09-03', 90, () => 0)) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-views-total')).toHaveTextContent(
      /^0回$/,
    );
  },
};

/** One week far above the others: it sets the scale, small weeks still show. */
export const BigOutlierWeek: Story = {
  args: {
    // Days 63–69 are one whole week (weeks end on day 90).
    gains: buildViewGains(
      series('2026-09-03', 90, (day) => (day > 62 && day <= 69 ? 9_000_000 : 150_000)),
    ),
  },
  play: async ({ canvasElement }) => {
    const all = bars(canvasElement);
    const heights = all.map((bar) => bar.getBoundingClientRect().height);
    const tallest = heights.indexOf(Math.max(...heights));
    // The outlier week (after the lead, the 9th of 12 weeks) is the full height; every
    // other bar is thin but still shows, far below it.
    await expect(tallest).toBe(9);
    await expect(all[tallest].style.height).toBe('100%');
    for (const [index, height] of heights.entries()) {
      if (index === tallest) continue;
      await expect(height).toBeGreaterThan(0);
      await expect(height).toBeLessThan(heights[tallest] / 10);
    }
  },
};

/** Ten most viewed: five show, 「10位まで見る」 opens the rest, numbered on from 6. */
export const TopTen: Story = {
  args: {
    topVideos: [
      ...topVideos,
      ...['6', '7', '8', '9', '10'].map((n, i) => ({
        id: `v${n}`,
        title: `歌 ${n}`,
        viewCount: 30_000_000 - i * 1_000_000,
      })),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const more = canvas.getByTestId('talent-top-videos-more');
    await expect(within(more).getByText('歌 6')).not.toBeVisible();
    await userEvent.click(canvas.getByText(ja.talent.views.more));
    await expect(within(more).getByText('歌 6')).toBeVisible();
    await expect(within(more).getAllByRole('listitem')[0]).toHaveTextContent(/^6歌 6/);
  },
};

/**
 * Long titles wrap to two lines and never push the count off the row, at phone
 * width (390px less the 16px gutters).
 */
export const LongTitles: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 358 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    topVideos: [
      {
        id: 'long1',
        title:
          '【#星街すいせい50万人記念ライブ】バックステージ映像ダイジェスト・リハーサルから本番までぜんぶ見せます【ホロライブ / 星街すいせい】'.repeat(
            2,
          ),
        viewCount: 1_234_567_890,
      },
      { id: 'long2', title: 'Stellar'.repeat(30), viewCount: 9_999 },
      { id: 'short', title: 'GHOST', viewCount: 12 },
    ],
  },
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getAllByRole('listitem');
    await expect(rows[0]).toHaveTextContent(/12\.34億回$/);
    await expect(rows[1]).toHaveTextContent(/9,999回$/);
    for (const row of rows) {
      const box = row.getBoundingClientRect();
      await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
      for (const cell of [...row.children]) {
        const cellBox = cell.getBoundingClientRect();
        await expect(cellBox.left).toBeGreaterThanOrEqual(box.left);
        await expect(cellBox.right).toBeLessThanOrEqual(box.right + 0.5);
      }
    }
    // The count is on one line, not squeezed under the title.
    const count = rows[0].lastElementChild as HTMLElement;
    await expect(count.getBoundingClientRect().height).toBeLessThan(30);
  },
};
