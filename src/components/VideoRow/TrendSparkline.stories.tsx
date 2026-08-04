import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { SparklineGradient, TrendSparkline } from './TrendSparkline';

const ACCENT = '#e879f9';
const GRADIENT_ID = 'trend-sparkline-story';

const meta = {
  title: 'UI/TrendSparkline',
  component: TrendSparkline,
  args: { gradientId: GRADIENT_ID, accent: ACCENT, ariaLabel: 'Recent view trend' },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <SparklineGradient id={GRADIENT_ID} accent={ACCENT} />
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TrendSparkline>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The ordinary case: a rising series with an end-point dot. */
export const Populated: Story = {
  args: { spark: [1_000, 1_400, 2_600, 4_100, 6_800], testId: 'spark-rising' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('spark-rising')).toBeInTheDocument();
  },
};

/**
 * Empty: a single known reading. There is no trend to draw yet, so the
 * component renders **nothing** rather than a misleading flat line — the row's
 * rate text carries the signal on its own.
 */
export const SinglePointNoLine: Story = {
  args: { spark: [5_000], testId: 'spark-single' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('spark-single')).not.toBeInTheDocument();
  },
};

/** Empty: no readings at all — same outcome, nothing drawn. */
export const NoReadings: Story = {
  args: { spark: [], testId: 'spark-none' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('spark-none')).not.toBeInTheDocument();
  },
};

/**
 * Boundary — the truthfulness guard (UI_SPEC R6): a missing reading is a **gap**
 * in the line, never a plotted `0`. A `0` would be a real value, and drawing one
 * where we simply have no data would lie about the video's history.
 */
export const NullReadingIsAGap: Story = {
  args: { spark: [80_000, null, 80_400, 82_900], testId: 'spark-gap' },
};

/**
 * Boundary — the Comeback shape: a long dormant plateau, then a sharp climb. The
 * geometry has to stay readable when almost all the variance sits at the end.
 */
export const FlatThenSpike: Story = {
  args: {
    spark: [1_000_000, 1_000_010, 1_000_030, 1_001_200, 1_004_020],
    accent: '#fbbf24',
    testId: 'spark-comeback',
  },
};
