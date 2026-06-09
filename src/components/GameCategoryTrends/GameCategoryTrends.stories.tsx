import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { GameCategoryTrends } from './GameCategoryTrends';

const meta = {
  title: 'Visualizations/GameCategoryTrends',
  component: GameCategoryTrends,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24, maxWidth: 820 }}>
        <Story />
      </div>
    ),
  ],
  args: { streams: HOLOLIVE_DATASET.streams },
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
  args: { streams: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('trends-empty')).toBeInTheDocument();
  },
};
