import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { Card } from './Card';

const meta = {
  title: 'UI/Card',
  component: Card,
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Spacious: Story = {
  args: { padding: 'lg', children: 'Roomy dashboard card (p-4 → sm:p-6 → lg:p-8).' },
};

export const Flat: Story = {
  args: { as: 'article', padding: 'sm', children: 'Flat 24px card (stat tiles, talent cards).' },
};
