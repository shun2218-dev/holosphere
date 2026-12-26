import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { Button } from './Button';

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
  args: { 'aria-label': 'メニュー', 'aria-expanded': false, children: <MenuIcon /> },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'メニュー' });
    await expect(button).toHaveAttribute('type', 'button');
    await expect(button.getBoundingClientRect().width).toBe(44);
    await expect(button.getBoundingClientRect().height).toBe(44);
  },
};

export const Disabled: Story = {
  args: { 'aria-label': 'メニュー', disabled: true, children: <MenuIcon /> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button')).toBeDisabled();
  },
};

/** The three lines `SiteNav` draws. */
function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" stroke="currentColor" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}
