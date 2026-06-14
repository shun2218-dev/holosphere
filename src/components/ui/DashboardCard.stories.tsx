import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { DashboardCard } from './DashboardCard';

const meta = {
  title: 'UI/DashboardCard',
  component: DashboardCard,
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DashboardCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithTooltip: Story = {
  args: {
    heading: 'When streams go live',
    sub: 'Hour-by-hour activity in JST.',
    tooltip: {
      label: 'About this heatmap',
      children: 'Each cell counts streams that started in that hour.',
    },
    children: <div className="h-24 rounded-lg bg-white/[0.04]" />,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'When streams go live',
    );
    await expect(canvas.getByRole('button', { name: 'About this heatmap' })).toBeVisible();
  },
};

export const NoTooltip: Story = {
  args: {
    heading: 'Upcoming celebrations',
    sub: 'Birthdays and debut anniversaries.',
    children: <div className="h-24 rounded-lg bg-white/[0.04]" />,
  },
};
