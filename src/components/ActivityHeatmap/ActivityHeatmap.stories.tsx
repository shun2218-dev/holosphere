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
