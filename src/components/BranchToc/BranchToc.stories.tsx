import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { LIST_PAGE } from '@/components/ui/list-page';

import { BranchToc } from './BranchToc';

const meta = {
  title: 'Branches/BranchToc',
  component: BranchToc,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: {
    label: 'このページの目次',
    items: [
      { id: 'lives', label: 'ライブ' },
      { id: 'songs', label: '歌' },
      { id: 'celebrations', label: '記念日' },
    ],
  },
} satisfies Meta<typeof BranchToc>;

export default meta;
type Story = StoryObj<typeof meta>;

const SMALL_PHONE = { viewport: { value: 'mobile1' } };

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole('link');
    await expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#lives',
      '#songs',
      '#celebrations',
    ]);
  },
};

/** A branch without lives or birthdays has fewer links. */
export const OnlySongs: Story = { args: { items: [{ id: 'songs', label: '歌' }] } };

/** Empty: nothing at all. */
export const Empty: Story = {
  args: { items: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('navigation')).toBeNull();
  },
};

export const EnglishOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: {
    label: 'On this page',
    items: [
      { id: 'lives', label: 'Lives' },
      { id: 'songs', label: 'Songs' },
      { id: 'celebrations', label: 'Anniversaries' },
    ],
  },
};
