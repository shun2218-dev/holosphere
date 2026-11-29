import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { Logo } from './Logo';

const meta = {
  title: 'UI/Logo',
  component: Logo,
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Logo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Header default — the size used in the nav. */
export const Default: Story = {
  args: { className: 'text-[17px]' },
};

/** Hero-scale lockup. */
export const Large: Story = {
  args: { className: 'text-3xl' },
};
