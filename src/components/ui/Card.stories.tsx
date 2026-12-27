import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { Card } from './Card';

const meta = {
  title: 'UI/Card',
  component: Card,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A number and what it is, as on the branch pages. */
export const Populated: Story = {
  args: {
    children: (
      <>
        <p className="text-muted text-xs">配信・動画の数</p>
        <p className="mt-1 font-semibold text-2xl tabular-nums">81,234</p>
      </>
    ),
  },
};

/** A list with nothing in it says so in a card that is a paragraph. */
export const EmptyMessage: Story = {
  args: { as: 'p', className: 'text-sm text-muted', children: 'まだ曲がありません。' },
};
