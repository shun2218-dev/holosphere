import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { Button } from './Button';
import { Icon } from './Icon';

const meta = {
  title: 'UI/Button',
  component: Button,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The phone menu's button: 44px square, named by its `aria-label`. */
export const Populated: Story = {
  args: {
    'aria-label': 'メニュー',
    'aria-expanded': false,
    children: <Icon name="menu" size="md" />,
  },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'メニュー' });
    await expect(button).toHaveAttribute('type', 'button');
    await expect(button.getBoundingClientRect().width).toBe(44);
    await expect(button.getBoundingClientRect().height).toBe(44);
  },
};

export const Disabled: Story = {
  args: { 'aria-label': 'メニュー', disabled: true, children: <Icon name="menu" size="md" /> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button')).toBeDisabled();
  },
};
