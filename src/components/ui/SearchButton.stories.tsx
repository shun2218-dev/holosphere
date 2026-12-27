import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { SearchButton } from './SearchButton';

const meta = {
  title: 'UI/SearchButton',
  component: SearchButton,
  args: { label: '検索' },
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SearchButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Beside a search box, whose `×` is only a line drawing. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: '検索' });
    await expect(button.getBoundingClientRect().width).toBe(48);
    await expect(getComputedStyle(button).borderRadius).toBe('0px');
  },
};

/** The smallest it gets. */
export const Small: Story = { args: { className: 'size-11' } };
