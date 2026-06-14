import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { Logo } from './Logo';

const meta = {
  title: 'UI/Logo',
  component: Logo,
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Logo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Header default — mark + two-tone wordmark at the nav's `text-sm`. */
export const Default: Story = {
  args: { className: 'text-sm' },
};

/** Hero-scale lockup. */
export const Large: Story = {
  args: { className: 'text-3xl' },
};

/** Mark only — exposes its own accessible name (`role="img"`). */
export const MarkOnly: Story = {
  args: { showWordmark: false, className: 'text-4xl' },
};
