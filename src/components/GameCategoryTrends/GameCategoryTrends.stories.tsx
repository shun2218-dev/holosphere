import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildCategoryTrends } from '@/domain/tag/category-trends';
import type { Stream } from '@/domain/types';

import { GameCategoryTrends } from './GameCategoryTrends';

// The component takes the prebuilt trends (as the pages compute them server-side).
const trendsOf = (streams: readonly Stream[]) => ({
  week: buildCategoryTrends(streams, 'week'),
  month: buildCategoryTrends(streams, 'month'),
  year: buildCategoryTrends(streams, 'year'),
});

const meta = {
  title: 'Visualizations/GameCategoryTrends',
  component: GameCategoryTrends,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b1226', padding: 24, maxWidth: 820 }}>
        <Story />
      </div>
    ),
  ],
  args: { trendsByGranularity: trendsOf(HOLOLIVE_DATASET.streams) },
} satisfies Meta<typeof GameCategoryTrends>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('category-trends')).toBeInTheDocument();
    await expect(canvas.getByLabelText('Category legend')).toBeInTheDocument();
  },
};

export const Yearly: Story = {
  args: { initialGranularity: 'year' },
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
  args: { trendsByGranularity: trendsOf(HOLOLIVE_DATASET.streams.slice(0, 1)) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('trends-empty')).toBeInTheDocument();
  },
};
