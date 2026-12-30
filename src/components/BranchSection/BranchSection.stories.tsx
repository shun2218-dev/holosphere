import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { LIST_PAGE } from '@/components/ui/list-page';

import { BranchSection } from './BranchSection';

const meta = {
  title: 'Branches/BranchSection',
  component: BranchSection,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: {
    id: 'lives',
    heading: 'ライブ',
    note: '開催が決まっているライブ。日付の近い順。',
    more: { label: 'ライブの一覧を見る', href: '/ja/lives' },
    children: <p className="border-line border-t py-4">中身</p>,
  },
} satisfies Meta<typeof BranchSection>;

export default meta;
type Story = StoryObj<typeof meta>;

const SMALL_PHONE = { viewport: { value: 'mobile1' } };

/** Named after its heading. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByRole('region', { name: 'ライブ' });
    await expect(section).toHaveAttribute('id', 'lives');
    await expect(within(section).getByRole('link')).toHaveAttribute('href', '/ja/lives');
  },
};

/** Only a heading, as over the people who graduated. */
export const Bare: Story = {
  args: { heading: '卒業・活動終了', note: undefined, more: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};

export const LongOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: {
    heading: 'Graduated or no longer active',
    note: 'Recent covers and original songs, newest first.',
    more: { label: 'See all 1,805 JP song videos', href: '/en/music?branch=jp' },
  },
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading');
    await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
  },
};
