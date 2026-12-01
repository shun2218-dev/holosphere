import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, spyOn, within } from 'storybook/test';

import { buildGrowthSeries } from '@/domain/talent/growth';

import { GrowthTrendChart } from './GrowthTrendChart';

// The parent owns the *empty-state* decision (pure server HTML, no chart JS). The
// chart's own states are in `GrowthChartCanvas.stories.tsx`; here, `GrowthChartLoader`
// picks the chart or its skeleton. Both stories set its screen size, so they don't
// depend on the browser's.
const DAYS = Array.from({ length: 14 }, (_, day) => ({
  videoId: 'v1',
  capturedAt: new Date(Date.UTC(2026, 4, 1 + day, 6)).toISOString(),
  viewCount: 120_000 + day * 8_000,
  likeCount: 5_000 + day * 300,
  commentCount: 600 + day * 40,
}));

/** Makes the loader see a desktop or a smaller screen. */
const onScreen = (size: 'desktop' | 'phone') => () => {
  const matchMedia = window.matchMedia.bind(window);
  const spy = spyOn(window, 'matchMedia').mockImplementation((query) => {
    if (query !== '(min-width: 1024px)') return matchMedia(query);
    return matchMedia(size === 'desktop' ? 'all' : 'not all');
  });
  return () => spy.mockRestore();
};

const meta = {
  title: 'Visualizations/GrowthTrendChart',
  component: GrowthTrendChart,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ padding: 24, maxWidth: 820 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GrowthTrendChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  args: { series: buildGrowthSeries(DAYS) },
  beforeEach: onScreen('desktop'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The chart library is only loaded now, so the first load can be slow.
    const chart = await canvas.findByTestId('growth-chart-canvas', {}, { timeout: 10_000 });
    await expect(chart).toBeInTheDocument();
    await expect(canvas.queryByTestId('growth-chart-skeleton')).toBeNull();
  },
};

/** Below 1024px, and on a desktop while the chart loads. */
export const Skeleton: Story = {
  args: { series: buildGrowthSeries(DAYS) },
  beforeEach: onScreen('phone'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The skeleton also shows while the chart loads. So load the chart first, then
    // check that it still doesn't appear.
    await import('./GrowthChartCanvas');
    await expect(canvas.findByTestId('growth-chart-canvas')).rejects.toThrow();
    await expect(canvas.getByTestId('growth-chart-skeleton')).toBeInTheDocument();
  },
};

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
