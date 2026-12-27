import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TALENT_PICTURES } from '@/data/talent-pictures';
import { calendarMonths } from '@/domain/live/live-calendar';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type CalendarEntry, type CalendarMonthView, LiveCalendar } from './LiveCalendar';

function entry(slug: string, title: string, from: number, to = from): CalendarEntry {
  const pad = (day: number) => String(day).padStart(2, '0');
  return {
    slug,
    title,
    href: `/ja/lives/${slug}`,
    days: from === to ? pad(from) : `${pad(from)}–${pad(to)}`,
    fullDays: `${from}日から${to}日`,
    runs: [{ from, to }],
    color: null,
    picture: TALENT_PICTURES[0],
  };
}

/** The months of 2027 with these lives in them, from 0 (January). */
function months(lives: Record<number, CalendarEntry[]>, isPast = false): CalendarMonthView[] {
  return calendarMonths([], 2027).map((month, index) => ({
    ...month,
    name: `2027年${index + 1}月`,
    isPast,
    lives: lives[index] ?? [],
  }));
}

const meta = {
  title: 'Lives/LiveCalendar',
  component: LiveCalendar,
  args: {
    year: 2027,
    count: 3,
    previous: { year: 2026, href: '/ja/lives?view=calendar&year=2026' },
    next: null,
    months: months({
      0: [entry('stage', 'hololive RECORDS MUSIC STAGE 2027', 9, 10)],
      1: [
        { ...entry('project', 'Midnight Grand Orchestra 2nd LIVE', 11), color: '#50e5f9' },
        {
          ...entry('lamy', '雪花ラミィ1st LIVE “Promesse de neige”', 26),
          color: '#8fdcff',
          picture: TALENT_PICTURES[1],
        },
      ],
    }),
    labels: ja.lives,
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 md:px-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LiveCalendar>;

export default meta;
type Story = StoryObj<typeof meta>;

const noSidewaysScroll = async (canvasElement: HTMLElement) => {
  const root = canvasElement.ownerDocument.documentElement;
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
};

/** A year with a few lives: their days are coloured, and each is a link under its month. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: '2027 3件' })).toBeVisible();
    await expect(canvas.getAllByRole('heading', { level: 3 })).toHaveLength(12);
    const days = canvas.getAllByTestId('live-calendar-day').map((day) => day.textContent);
    await expect(days).toEqual(['9', '10', '11', '26']);
    // 9 January 2027 is a Saturday, so the 10th starts the next row.
    const [ninth, tenth] = canvas.getAllByTestId('live-calendar-day');
    await expect(tenth.getBoundingClientRect().left).toBeLessThan(
      ninth.getBoundingClientRect().left,
    );
    const january = within(canvas.getByTestId('live-month-2027-01'));
    await expect(january.getByRole('link')).toHaveAttribute('href', '/ja/lives/stage');
    const previous = canvas.getByRole('link', { name: '2026年のカレンダー' });
    await expect(previous).toHaveAttribute('href', '/ja/lives?view=calendar&year=2026');
    await expect(previous.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(canvas.queryByTestId('live-calendar-next')).toBeNull();
  },
};

/** On a phone, a month without lives is one line. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const april = canvas.getByTestId('live-month-2027-04');
    await expect(within(april).getByText('予定なし')).toBeVisible();
    await expect(april.getBoundingClientRect().height).toBeLessThan(50);
    await noSidewaysScroll(canvasElement);
  },
};

/** A tour twice in a month, two artists on one day, and a long title. */
export const SharedDayAndLongTitle: Story = {
  args: {
    labels: en.lives,
    count: 2,
    next: { year: 2028, href: '/en/lives?view=calendar&year=2028' },
    months: months({
      6: [
        {
          ...entry('tour', 'A tour', 12),
          days: '12, 27',
          runs: [
            { from: 12, to: 12 },
            { from: 27, to: 27 },
          ],
          color: '#50e5f9',
        },
        {
          ...entry('long', `A live with averyveryverylongword${'withoutanyspaces'.repeat(3)}`, 27),
          color: '#ffc83d',
        },
      ],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [only, shared] = canvas.getAllByTestId('live-calendar-day');
    await expect(only).toHaveTextContent('12');
    await expect(getComputedStyle(only).backgroundImage).toBe('none');
    await expect(shared).toHaveTextContent('27');
    await expect(getComputedStyle(shared).backgroundImage).toContain('linear-gradient');
    await expect(canvas.getByRole('link', { name: 'Calendar for 2028' })).toBeVisible();
    await noSidewaysScroll(canvasElement);
  },
};

/** A live over the end of a month is under both, with only the days in each. */
export const OverTheEndOfAMonth: Story = {
  args: {
    count: 1,
    months: months({
      0: [entry('across', 'Two nights', 31)],
      1: [entry('across', 'Two nights', 1)],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const days = canvas.getAllByTestId('live-calendar-day').map((day) => day.textContent);
    await expect(days).toEqual(['31', '1']);
    await expect(canvas.getAllByRole('link', { name: 'Two nights' })).toHaveLength(2);
  },
};

/** One live in a past year, whose performers aren't confirmed: no picture, only colour. */
export const PastAndNamesUnconfirmed: Story = {
  args: {
    count: 1,
    previous: null,
    months: months(
      { 0: [{ ...entry('second-fes', 'hololive 2nd fes.', 24), picture: undefined }] },
      true,
    ),
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: '2027 1件' })).toBeVisible();
    await expect(canvas.getByTestId('talent-avatar-colour')).toBeInTheDocument();
    await expect(canvas.getAllByText('公演なし')).toHaveLength(11);
    await expect(canvas.queryByText('予定なし')).toBeNull();
  },
};

/**
 * A year where most months have no lives. The page only asks for a year with at least one.
 * An empty month is dimmed. Its 「予定なし」 shows on a phone, and is only read out on a PC, on
 * purpose (#529).
 */
export const MonthsWithoutLives: Story = {
  args: {
    count: 1,
    previous: null,
    months: months({ 4: [entry('one', 'hololive SUPER EXPO 2027', 15, 16)] }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('link')).toHaveLength(1);
    await expect(canvas.getAllByTestId('live-calendar-day')).toHaveLength(2);
    await expect(canvas.getAllByText('予定なし')).toHaveLength(11);
  },
};
