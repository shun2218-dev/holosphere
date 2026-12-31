import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { ViewCount } from './ViewCount';

const meta = {
  title: 'UI/ViewCount',
  component: ViewCount,
  args: { label: '再生数', value: 1_234_567, hiddenLabel: '非公開', locale: 'ja', testId: 'views' },
  decorators: [
    (Story) => (
      <div className="p-5 text-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ViewCount>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('views')).toHaveTextContent('123万');
  },
};

export const English: Story = {
  args: { label: 'Views', hiddenLabel: 'not published', locale: 'en' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('views')).toHaveTextContent('1.2M');
  },
};

/** A hidden count is a dash with a note, never 0. */
export const Hidden: Story = {
  args: { value: null },
  play: async ({ canvasElement }) => {
    const views = within(canvasElement).getByTestId('views');
    await expect(views).toHaveTextContent('—');
    await expect(views).toHaveTextContent('非公開');
    await expect(views).not.toHaveTextContent('0');
  },
};

export const Zero: Story = {
  args: { value: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('views')).toHaveTextContent('0');
  },
};
