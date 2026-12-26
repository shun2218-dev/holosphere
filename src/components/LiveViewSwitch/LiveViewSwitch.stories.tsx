import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { LiveViewSwitch } from './LiveViewSwitch';

const meta = {
  title: 'Lives/LiveViewSwitch',
  component: LiveViewSwitch,
  args: {
    locale: 'ja',
    choice: { kind: null, talentId: null, view: 'list', year: null },
    labels: ja.lives.views,
  },
  decorators: [
    (Story) => (
      <div className="flex p-5">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LiveViewSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The list is shown: two square icons joined in one frame. */
export const List: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole('link', { name: '一覧' });
    const calendar = canvas.getByRole('link', { name: 'カレンダー' });
    await expect(list).toHaveAttribute('aria-current', 'true');
    await expect(calendar).not.toHaveAttribute('aria-current');
    await expect(calendar).toHaveAttribute('href', '/ja/lives?view=calendar');
    await expect(calendar).toHaveAttribute('title', 'カレンダー');
    const [left, right] = [list.getBoundingClientRect(), calendar.getBoundingClientRect()];
    await expect(left.right).toBe(right.left);
    for (const box of [left, right]) {
      await expect(box.width).toBeGreaterThanOrEqual(44);
      await expect(box.height).toBeGreaterThanOrEqual(44);
    }
  },
};

/** The calendar is shown, filtered: the list keeps the filters, but has every year. */
export const CalendarWithFilters: Story = {
  args: {
    locale: 'en',
    labels: en.lives.views,
    choice: { kind: 'solo', talentId: 'watame', view: 'calendar', year: 2024 },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Calendar' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(canvas.getByRole('link', { name: 'List' })).toHaveAttribute(
      'href',
      '/en/lives?kind=solo&talent=watame',
    );
  },
};
