import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { LIST_PAGE } from '@/components/ui/list-page';

import { BranchSwitch } from './BranchSwitch';

const meta = {
  title: 'Branches/BranchSwitch',
  component: BranchSwitch,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: { current: 'JP', locale: 'ja', label: 'ブランチ' },
} satisfies Meta<typeof BranchSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: 'mobile2' } };
/** The one shown has a line, and `aria-current` for screen readers. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole('link');
    await expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/ja/branches/jp',
      '/ja/branches/en',
      '/ja/branches/id',
    ]);
    await expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([
      'page',
      null,
      null,
    ]);
    for (const link of links) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

export const LastOne: Story = { args: { current: 'ID', locale: 'en', label: 'Branches' } };

export const OnAPhone: Story = { globals: PHONE };
