import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { buildCategoryTrends, groupCategoryTrends } from '@/domain/tag/category-trends';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import type { Stream } from '@/domain/types';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { GameCategoryTrends } from './GameCategoryTrends';

// The component takes the prebuilt trends (as the pages compute them server-side).
const trendsOf = (streams: readonly Stream[]) => ({
  week: buildCategoryTrends(streams, 'week'),
  month: buildCategoryTrends(streams, 'month'),
  year: buildCategoryTrends(streams, 'year'),
});
const groupsOf = (streams: readonly Stream[]) => {
  const { week, month, year } = trendsOf(streams);
  return {
    week: groupCategoryTrends(week),
    month: groupCategoryTrends(month),
    year: groupCategoryTrends(year),
  };
};

/** Nine years of every category, in amounts that rise and fall. */
const HISTORY: Stream[] = Array.from({ length: 110 }, (_, month) =>
  STREAM_CATEGORIES.flatMap((category, index) =>
    Array.from(
      { length: Math.round((1 + month / 12) * (1.2 + Math.sin(month * (index + 1)))) },
      (_unused, n) => ({
        id: `${month}-${category}-${n}`,
        title: '',
        hostId: 'x',
        startedAt: new Date(Date.UTC(2017, 8 + month, 1 + ((n * 7 + index) % 28))).toISOString(),
        durationMin: 30 + index * 20,
        kind: 'solo' as const,
        participantIds: ['x'],
        tags: [category],
      }),
    ),
  ),
).flat();

const meta = {
  title: 'Visualizations/GameCategoryTrends',
  component: GameCategoryTrends,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="bg-page p-5 text-ink">
        <Story />
      </div>
    ),
  ],
  args: {
    trendsByGranularity: trendsOf(HISTORY),
    locale: 'en',
    labels: en.categoryTrends.chart,
  },
} satisfies Meta<typeof GameCategoryTrends>;

export default meta;
type Story = StoryObj<typeof meta>;

/** All ten categories, as on a talent's page. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img')).toBeInTheDocument();
    await expect(canvas.queryByTestId('trends-outline')).toBeNull();
    for (const button of canvas.getAllByRole('button')) {
      const { width, height } = button.getBoundingClientRect();
      await expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
  },
};

export const Japanese: Story = {
  args: { locale: 'ja', labels: ja.categoryTrends.chart },
};

export const Yearly: Story = {
  args: { initialGranularity: 'year' },
};

export const Weekly: Story = {
  args: { initialGranularity: 'week' },
};

/** The five groups of `/tags`. The arrow keys move from point to point. */
export const Groups: Story = {
  args: {
    trendsByGranularity: groupsOf(HISTORY),
    grouped: true,
    locale: 'ja',
    labels: ja.categoryTrends.chart,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('trends-outline')).toBeInTheDocument();
    // The theme's page colour is the one that the separators use.
    const separator = canvas.getByTestId('trends-separator-rest');
    await expect(getComputedStyle(canvas.getByTestId('trends-plot')).backgroundColor).toBe(
      getComputedStyle(separator).stroke,
    );

    const slider = canvas.getByRole<HTMLInputElement>('slider');
    slider.focus();
    await expect(slider.value).toBe('109');
    await userEvent.keyboard('{ArrowLeft}');
    await expect(canvas.getByTestId('trends-tooltip')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByTestId('trends-tooltip')).toBeNull();
  },
};

/** 232px of chart, as on a 320px screen: no sideways scrolling or overlapping years. */
export const NarrowGroups: Story = {
  args: { ...Groups.args, locale: 'en', labels: en.categoryTrends.chart },
  decorators: [
    (Story) => (
      <div style={{ width: 280 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chart = canvas.getByTestId('category-trends');
    await expect(chart.scrollWidth).toBeLessThanOrEqual(280);
    // The story's screen can be wide, so check the labels that a phone shows.
    const labels = [...canvas.getByTestId('trends-years').children].filter(
      (label) => !label.classList.contains('max-sm:hidden'),
    );
    await expect(labels.length).toBeGreaterThan(2);
    const boxes = labels.map((label) => label.getBoundingClientRect());
    for (const [index, box] of boxes.slice(1).entries()) {
      await expect(box.left).toBeGreaterThan(boxes[index].right);
    }
  },
};

/** Only Shorts and the other categories: the legend names nothing else. */
export const TwoGroups: Story = {
  args: {
    ...Groups.args,
    trendsByGranularity: groupsOf(
      HISTORY.filter(({ tags }) => ['shorts', 'cover', 'other'].includes(tags[0])),
    ),
  },
  play: async ({ canvasElement }) => {
    const legend = within(canvasElement).getByTestId('trends-legend');
    await expect(legend.children).toHaveLength(2);
  },
};

export const Empty: Story = {
  args: { trendsByGranularity: trendsOf([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('trends-empty')).toBeInTheDocument();
  },
};

/** A single stream gives one bucket, which is too little for a chart. */
export const SingleBucket: Story = {
  args: { trendsByGranularity: trendsOf(HISTORY.slice(0, 1)) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('trends-empty')).toBeInTheDocument();
  },
};
