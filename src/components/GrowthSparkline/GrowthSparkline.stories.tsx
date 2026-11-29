import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import type { CSSProperties } from 'react';
import { expect, within } from 'storybook/test';

import type { GrowthPoint, GrowthSeries } from '@/domain/talent/growth';

import { GrowthSparkline } from './GrowthSparkline';

const pt = (
  date: string,
  views: number | null,
  viewVelocity: number | null = null,
): GrowthPoint => ({
  date,
  views,
  likes: null,
  comments: null,
  viewVelocity,
});

// A gently climbing aggregate with one mid-series gap (a hidden sweep) to exercise
// the null-safe line break.
const POINTS: GrowthPoint[] = [
  pt('2024-03-01', 120_000),
  pt('2024-03-08', 138_000),
  pt('2024-03-15', 151_000),
  pt('2024-03-22', null),
  pt('2024-03-29', 184_000),
  pt('2024-04-05', 205_000),
  pt('2024-04-12', 233_000, 4_000),
];

const SERIES: GrowthSeries = {
  points: POINTS,
  hasData: true,
  videoCount: 42,
  latestViews: 233_000,
  viewsGained: 113_000,
  velocityWindowDays: 7,
  spanDays: 42,
  latestCapturedAt: '2024-04-12T18:00:00.000Z',
};

const EMPTY: GrowthSeries = {
  points: [],
  hasData: false,
  videoCount: 0,
  latestViews: null,
  viewsGained: null,
  velocityWindowDays: 7,
  spanDays: 0,
  latestCapturedAt: null,
};

const meta = {
  title: 'Visualizations/GrowthSparkline',
  component: GrowthSparkline,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b1226', padding: 24, maxWidth: 380 }}>
        <Story />
      </div>
    ),
  ],
  args: { series: SERIES, locale: 'en' },
} satisfies Meta<typeof GrowthSparkline>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('growth-sparkline-svg')).toBeInTheDocument();
    await expect(canvas.getByTestId('growth-sparkline-summary')).toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: { series: EMPTY },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('growth-sparkline-empty')).toBeInTheDocument();
  },
};

/** Two readings, the latest one hidden, in a talent's colour. */
export const ThemedWithHiddenLatest: Story = {
  args: {
    series: {
      ...SERIES,
      points: [pt('2024-03-01', 120_000), pt('2024-03-08', 138_000), pt('2024-03-15', null)],
    },
  },
  decorators: [
    (Story) => (
      <div style={{ '--hs-accent': '#ff8fdf' } as CSSProperties}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('growth-sparkline')).toBeInTheDocument();
  },
};
