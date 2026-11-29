import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import type { CSSProperties } from 'react';
import { expect, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { CelebrationCalendar } from './CelebrationCalendar';

const meta = {
  title: 'Visualizations/CelebrationCalendar',
  component: CelebrationCalendar,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b1226', padding: 24, maxWidth: 480 }}>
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

/** Nobody to celebrate: a sentence, not an empty strip. */
export const Empty: Story = {
  args: { talents: [] },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId('calendar-empty')).toBeVisible();
  },
};

/** As on a talent's page: one person, over a whole year, in another accent. */
export const OneTalentThemed: Story = {
  args: { talents: HOLOLIVE_DATASET.talents.slice(0, 1), horizonDays: 366 },
  decorators: [
    (Story) => (
      <div style={{ '--hs-accent': '#ff8fdf', '--hs-page': '#331e39' } as CSSProperties}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect((await canvas.findAllByTestId(/^celebration-/)).length).toBeGreaterThan(0);
  },
};
