import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildActivityHeatmap } from '@/domain/heatmap';

import { ActivityHeatmap } from './ActivityHeatmap';

const meta = {
  title: 'Visualizations/ActivityHeatmap',
  component: ActivityHeatmap,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24 }}>
        <Story />
      </div>
    ),
  ],
  // The component takes the prebuilt grid (as the pages compute it server-side).
  args: { heatmap: buildActivityHeatmap(HOLOLIVE_DATASET.streams) },
} satisfies Meta<typeof ActivityHeatmap>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const TogglesMetric: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const minutes = canvas.getByTestId('heatmap-metric-minutes');
    await expect(minutes).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(minutes);
    await expect(minutes).toHaveAttribute('aria-pressed', 'true');
  },
};

// The dashboard now feeds the heatmap from `analytics_snapshots['activity_heatmap']`
// (UI_SPEC §3.4), which is stream-volume only — no live-minutes — so the metric
// toggle is hidden. Simulated here by stripping minutes from the prebuilt grid.
const countsOnly = (() => {
  const full = buildActivityHeatmap(HOLOLIVE_DATASET.streams);
  return {
    ...full,
    maxLiveMinutes: 0,
    cells: full.cells.map((c) => ({ ...c, liveMinutes: 0 })),
  };
})();

export const FromSnapshot: Story = {
  args: { heatmap: countsOnly },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('heatmap-metric-minutes')).not.toBeInTheDocument();
  },
};
