import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { packTimelineStreams } from '@/domain/timeline-wire';

import { StreamTimeline } from './StreamTimeline';

const meta = {
  title: 'Visualizations/StreamTimeline',
  component: StreamTimeline,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b1226', padding: 24 }}>
        <Story />
      </div>
    ),
  ],
  // The component takes the packed projection (as the pages build it server-side).
  args: { wire: packTimelineStreams(HOLOLIVE_DATASET.streams) },
} satisfies Meta<typeof StreamTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Weekly: Story = {
  args: { initialGranularity: 'week' },
};

export const Daily: Story = {
  args: { initialGranularity: 'day' },
};

export const FiltersByTag: Story = {
  args: { initialGranularity: 'month' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const apexChip = canvas.getByTestId('tag-apex');
    await expect(apexChip).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(apexChip);
    await expect(apexChip).toHaveAttribute('aria-pressed', 'true');

    // Only the single APEX stream remains → exactly one March bucket.
    const buckets = canvas.getAllByTestId(/^bucket-/);
    await expect(buckets).toHaveLength(1);
  },
};

export const TogglesGranularity: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dayButton = canvas.getByRole('button', { name: 'day' });

    await userEvent.click(dayButton);
    await expect(dayButton).toHaveAttribute('aria-pressed', 'true');
    // Daily granularity splits activity into more buckets than monthly.
    await expect(canvas.getAllByTestId(/^bucket-/).length).toBeGreaterThan(1);
  },
};
