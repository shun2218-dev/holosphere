import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { Badge } from './Badge';

const meta = {
  title: 'UI/Badge',
  component: Badge,
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { children: 'Minecraft' },
};

export const Compact: Story = {
  args: { size: 'sm', children: 'Gamers' },
};
