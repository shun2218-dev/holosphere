import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { MenuLines } from '@/components/SiteNav/MenuLines';

import { IconButton } from './IconButton';

const meta = {
  title: 'UI/IconButton',
  component: IconButton,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The header menu's button: 44px square, named by its `aria-label`. */
export const Populated: Story = {
  args: {
    'aria-label': 'メニュー',
    'aria-expanded': false,
    children: <MenuLines />,
  },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'メニュー' });
    await expect(button).toHaveAttribute('type', 'button');
    await expect(button.getBoundingClientRect().width).toBe(44);
    await expect(button.getBoundingClientRect().height).toBe(44);
  },
};

export const Disabled: Story = {
  args: { 'aria-label': 'メニュー', disabled: true, children: <MenuLines /> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button')).toBeDisabled();
  },
};
