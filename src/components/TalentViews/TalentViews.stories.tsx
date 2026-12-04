import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { GrowthPoint } from '@/domain/talent/growth';
import { buildViewGains } from '@/domain/talent/weekly-views';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentViews } from './TalentViews';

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

const topVideos = [
  { id: 'bibi', title: 'ビビデバ / 星街すいせい(official)', viewCount: 190_000_000 },
  { id: 'phony', title: 'フォニイ / 星街すいせい(Cover)', viewCount: 67_280_000 },
  { id: 'stellar', title: 'Stellar Stellar / 星街すいせい(official)', viewCount: 57_150_000 },
  { id: 'soiree', title: 'ソワレ / 星街すいせい(official)', viewCount: 36_380_000 },
  { id: 'king', title: 'KING / 星街すいせい(Cover)', viewCount: 34_780_000 },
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
      <div className="max-w-[760px] p-4 md:p-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentViews>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-views-total')).toHaveTextContent(/^\+\d[\d,.]*万回$/);
    await expect(
      canvas.getByText(
        '2026年9月3日〜2026年12月2日（90日間）に増えた再生数。自分のチャンネルの1,144本の合計です。',
      ),
    ).toBeVisible();
    const bars = canvas.getByRole('img');
    await expect(bars.children).toHaveLength(12);
    await expect(bars).toHaveAccessibleName(
      /^週ごとに増えた再生数の棒グラフ。.*12月2日までの週 \d/,
    );
    const rows = within(canvas.getByTestId('talent-top-videos')).getAllByRole('listitem');
    await expect(rows).toHaveLength(5);
    await expect(rows[0]).toHaveTextContent('1ビビデバ / 星街すいせい(official)1.9億回');
    await expect(within(rows[0]).getByRole('link')).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=bibi',
    );
  },
};

export const English: Story = {
  args: { locale: 'en', labels: en.talent.views },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-views-total')).toHaveTextContent(/^\+\d[\d.]*M views$/);
    await expect(canvas.getAllByRole('listitem')[0]).toHaveTextContent('190M views');
  },
};

/** Why the page says 「デビューは…」 and since when: the new talent's real reason (#427). */
const NO_READINGS =
  'このサイトはまだ熱千めらの再生数を記録していません（デビューは2026年9月24日）。記録が2日分そろうと、ここに週ごとの棒が出ます。';
const ONE_READING =
  'このサイトが熱千めらの再生数を記録しはじめたのは2026年12月4日です（デビューは2026年9月24日）。増えた数は2つの日の記録の差なので、記録が2日分そろうと、ここに週ごとの棒が出ます。記録を始める前に増えた分は数えません。';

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

/** Four days of history: a single short week, read with its real first and last day. */
export const OneWeekOnly: Story = {
  args: {
    gains: buildViewGains(series('2026-11-28', 4, () => 31_000)),
    videoCount: 3,
    topVideos: topVideos.slice(0, 2),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-views-total')).toHaveTextContent('+12.4万回');
    const bars = canvas.getByRole('img');
    await expect(bars.children).toHaveLength(1);
    await expect(bars).toHaveAccessibleName(
      '週ごとに増えた再生数の棒グラフ。11月28日〜12月2日 12.4万回',
    );
  },
};

/** Views counted, but none gained: `0`, without a plus, like the summary. */
/** {@link ninetyDays} with no reading on days 56–82 (10月29日〜11月24日). */
const gapped = ninetyDays.filter((_, day) => day < 56 || day > 82);

/**
 * No readings for four weeks in November (#395): those weeks, and the week the gap ends
 * in, are dotted 記録なし outlines instead of one tall bar; the total still counts it all.
 */
export const WeeksWithNoRecord: Story = {
  args: { gains: buildViewGains(gapped) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The total is the same as with no gap: the first and last readings are the same.
    await expect(buildViewGains(gapped)?.total).toBe(buildViewGains(ninetyDays)?.total);
    await expect(canvas.getByTestId('talent-views-total')).toHaveTextContent(/^\+[\d,]+万回$/);
    const bars = [...canvas.getByRole('img').children] as HTMLElement[];
    await expect(bars).toHaveLength(12);
    const unrecorded = bars.map((bar) => bar.hasAttribute('data-unrecorded'));
    await expect(unrecorded).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
      false,
    ]);
    // The last week is a normal bar, about as tall as the weeks before the gap, not the
    // gap's catch-up.
    const height = (bar: HTMLElement) => Number.parseFloat(bar.style.height);
    await expect(height(bars[11])).toBeLessThan(height(bars[0]) * 1.5);
    // The scale comes from the recorded weeks only: the tallest of them is the full
    // height (so the bars are not all shrunk by a hidden catch-up value).
    const recorded = bars.filter((bar) => !bar.hasAttribute('data-unrecorded'));
    await expect(Math.max(...recorded.map(height))).toBe(100);
    await expect(canvas.getByRole('img')).toHaveAccessibleName(
      /10月28日までの週 \d[^、]*、11月4日までの週 記録なし、.*、11月25日までの週 記録なし、12月2日までの週 \d/,
    );
    await expect(canvas.getByTestId('talent-views-unrecorded-note')).toHaveTextContent(
      ja.talent.views.noRecordNote,
    );
  },
};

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
    const bars = [...within(canvasElement).getByRole('img').children] as HTMLElement[];
    const heights = bars.map((bar) => bar.getBoundingClientRect().height);
    const tallest = heights.indexOf(Math.max(...heights));
    // The outlier week (the 9th of 12) is the full height; every other week is a
    // thin bar that still shows, far below it.
    await expect(tallest).toBe(8);
    await expect(bars[tallest].style.height).toBe('100%');
    for (const [index, height] of heights.entries()) {
      if (index === tallest) continue;
      await expect(height).toBeGreaterThan(0);
      await expect(height).toBeLessThan(heights[tallest] / 10);
    }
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
    await expect(rows[0]).toHaveTextContent(/12\.3億回$/);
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
