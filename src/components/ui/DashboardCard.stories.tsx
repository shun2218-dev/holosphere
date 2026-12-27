import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { DashboardCard } from './DashboardCard';

const meta = {
  title: 'UI/DashboardCard',
  component: DashboardCard,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DashboardCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The members of a branch, as on `/branches/jp`. */
export const WithSub: Story = {
  args: {
    heading: '活動中のタレント',
    sub: '期とデビューの順に並べています。順位ではありません。',
    children: <p>ときのそら</p>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: '活動中のタレント' })).toBeVisible();
    await expect(canvas.getByRole('article')).toBeVisible();
  },
};

/** Without the line under the heading, the content is further from the heading. */
export const HeadingOnly: Story = {
  args: { heading: '卒業・活動終了', children: <p>湊あくあ</p> },
};

export const LongHeadingOnAPhone: Story = {
  args: {
    heading: 'とても長い見出しがここに入っても枠からはみ出さずに折り返します',
    children: 'x',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};
