import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { PageHeader } from './PageHeader';

const meta = {
  title: 'UI/PageHeader',
  component: PageHeader,
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithIntro: Story = {
  args: {
    title: 'Analytics',
    intro: 'Streaming-behaviour analytics for Hololive.',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Analytics' })).toBeVisible();
  },
};

export const TitleOnly: Story = {
  args: {
    title: (
      <>
        Holo<span className="text-fuchsia-400">Sphere</span>
      </>
    ),
  },
};
