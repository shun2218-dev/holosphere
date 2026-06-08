import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { CelebrationCalendar } from './CelebrationCalendar';

const meta = {
  title: 'Visualizations/CelebrationCalendar',
  component: CelebrationCalendar,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24, maxWidth: 480 }}>
        <Story />
      </div>
    ),
  ],
  // Fixed reference date so the story (and its play test) are deterministic;
  // early March catches several debut anniversaries and birthdays in the fixture.
  args: { talents: HOLOLIVE_DATASET.talents, referenceDate: '2024-03-01', horizonDays: 30 },
} satisfies Meta<typeof CelebrationCalendar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvas.getAllByTestId(/^celebration-/);
    await expect(items.length).toBeGreaterThan(0);
  },
};
