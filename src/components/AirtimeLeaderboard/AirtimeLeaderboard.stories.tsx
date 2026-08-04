import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildAirtimeLeaderboard } from '@/domain/talent/leaderboard';

import { AirtimeLeaderboard } from './AirtimeLeaderboard';

const meta = {
  title: 'Visualizations/AirtimeLeaderboard',
  component: AirtimeLeaderboard,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24, maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
  // The component takes the prebuilt ranking (as the pages compute it server-side).
  args: {
    entries: buildAirtimeLeaderboard(HOLOLIVE_DATASET.talents, HOLOLIVE_DATASET.streams),
  },
} satisfies Meta<typeof AirtimeLeaderboard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByTestId(/^leaderboard-row-/);
    await expect(rows.length).toBeGreaterThan(0);
  },
};
