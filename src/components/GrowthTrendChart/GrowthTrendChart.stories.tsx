import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { buildGrowthSeries } from '@/domain/talent/growth';

import { GrowthTrendChart } from './GrowthTrendChart';

// The parent owns the *empty-state* decision (pure server HTML, no chart JS). The
// populated, desktop-gated Recharts path is proven directly in
// `GrowthChartCanvas.stories.tsx`, so these stories stay deterministic and never pull
// the chart library into the browser test.
const meta = {
  title: 'Visualizations/GrowthTrendChart',
  component: GrowthTrendChart,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24, maxWidth: 820 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GrowthTrendChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  args: { series: buildGrowthSeries([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('growth-trend-empty')).toBeInTheDocument();
    await expect(canvas.getByText('Not enough data yet')).toBeInTheDocument();
  },
};

export const SingleReading: Story = {
  // A lone capture is not enough to draw a trend → still the empty state.
  args: {
    series: buildGrowthSeries([
      {
        videoId: 'v1',
        capturedAt: '2026-05-01T06:00:00Z',
        viewCount: 120_000,
        likeCount: 5_000,
        commentCount: 600,
      },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('growth-trend-empty')).toBeInTheDocument();
  },
};
