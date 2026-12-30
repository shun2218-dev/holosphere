import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { LiveRow, TodayMark } from './LiveRow';

const live = {
  slug: '6th-fes',
  href: '/ja/lives/6th-fes',
  title: 'hololive 6th fes. Color Rise Harmony',
  date: '03.08–09',
  startDate: '2025-03-08',
};

const meta = {
  title: 'Lives/LiveRow',
  component: LiveRow,
  args: { live, year: '2025', place: '幕張メッセ', badge: 'ゲスト', heading: 'h3' },
  decorators: [
    (Story) => (
      <ul className="mx-auto max-w-[944px] p-5 text-ink">
        <Story />
      </ul>
    ),
  ],
} satisfies Meta<typeof LiveRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The title's link covers the whole row, the date too. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: live.title });
    await expect(link).toHaveAttribute('href', live.href);
    const date = canvas.getByText('03.08–09').getBoundingClientRect();
    await expect(document.elementFromPoint(date.left + 5, date.bottom - 5)).toBe(link);
  },
};

/** Only a date and a title. */
export const Bare: Story = {
  args: { year: undefined, place: null, badge: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText('ゲスト')).toBeNull();
    await expect(canvasElement.querySelector('time')).toHaveTextContent(/^03\.08–09$/);
  },
};

/** A show is today: in words, after the date in the reading order, and the row still opens. */
export const Today: Story = {
  args: { live: { ...live, mark: '本日開催' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const mark = canvas.getByText('本日開催');
    await expect(mark).toBeVisible();
    // Not in the date itself, but right after it.
    await expect(canvasElement.querySelector('time')).toHaveTextContent(/^2025 03\.08–09$/);
    await expect(mark.parentElement).toHaveTextContent('03.08–09 本日開催');
    const { left, top } = mark.getBoundingClientRect();
    await expect(document.elementFromPoint(left + 5, top + 5)).toBe(canvas.getByRole('link'));
  },
};

/** The same on a narrow phone, with the most days a row has. */
export const TodayOnAPhone: Story = {
  args: {
    live: { ...live, date: '08.03、09.17–18、2026.02.27', mark: '本日開催' },
    place: '横浜、東京、クアラルンプール',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole('article');
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  },
};

/** No room for the mark after the date: on its own line, it starts where the date does. */
export const MarkOnItsOwnLine: Story = {
  render: () => (
    <li className="w-20">
      {/* As wide in any font. */}
      <span className="inline-block w-[70px]">03.08</span>
      <TodayMark>本日開催</TodayMark>
    </li>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const date = canvas.getByText('03.08').getBoundingClientRect();
    const mark = canvas.getByText('本日開催').getBoundingClientRect();
    await expect(mark.top).toBeGreaterThanOrEqual(date.bottom - 1);
    await expect(mark.left).toBeCloseTo(date.left, 0);
  },
};

/** A long title and several days, on a phone. */
export const LongOnAPhone: Story = {
  args: {
    live: {
      ...live,
      title: 'HOSHIMACHI SUISEI ARENA TOUR 2026「Once Upon a Stellar」',
      date: '08.03、09.17–18、2026.02.27',
    },
    place: '横浜、東京、クアラルンプール',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole('article');
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  },
};
