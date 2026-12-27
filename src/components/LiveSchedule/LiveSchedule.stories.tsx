import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { LiveSchedule, type ScheduleStop } from './LiveSchedule';

const person = (index: number, name: string): LivePerson => {
  const picture = TALENT_PICTURES[index];
  return {
    id: picture.talentId,
    name,
    color: '#50E5F9',
    picture,
    href: `/ja/talents/${picture.talentId}`,
  };
};

const stops: ScheduleStop[] = [
  {
    startDate: '2025-07-12',
    date: '07.12',
    weekday: '土',
    city: 'シドニー',
    venue: 'ICC Sydney',
    event: 'SMASH!',
    guests: [person(0, '出演者1'), person(1, 'エリザベス・ローズ・ブラッドフレイム')],
  },
  {
    startDate: '2025-07-27',
    date: '07.27',
    weekday: '日',
    city: '香港',
    venue: 'Hopewell Hotel Grand Ballroom',
    guests: [person(2, '出演者3')],
  },
  {
    startDate: '2026-02-27',
    date: '02.27',
    weekday: '金',
    city: '台北',
    venue: 'Taipei Music Center',
    guests: [person(3, '出演者4'), person(4, '出演者5')],
  },
];

const meta = {
  title: 'Lives/LiveSchedule',
  component: LiveSchedule,
  args: { stops, showCount: 3, labels: ja.lives.detail.schedule },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 text-ink md:px-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LiveSchedule>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A guest or two in each city. The year is said once, and again when it changes. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: '日程 3公演' })).toBeVisible();
    const dates = canvas.getAllByRole('listitem').map((row) => row.querySelector('time'));
    await expect(dates.map((date) => date?.textContent)).toEqual([
      '2025 07.12 土',
      '07.27 日',
      '2026 02.27 金',
    ]);
    await expect(canvas.getByText('ICC Sydney · SMASH!')).toBeVisible();
    await expect(canvas.getByRole('link', { name: '出演者3' })).toHaveAttribute(
      'href',
      stops[1].guests[0].id === null ? '' : stops[1].guests[0].href,
    );
  },
};

/** The guests go under the venue, and nothing is wider than the screen. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** A whole group joined in one city, and four people in the next. */
export const ManyGuests: Story = {
  args: {
    showCount: 2,
    stops: [
      {
        ...stops[0],
        guests: Array.from({ length: 8 }, (_, i) => person(i, `出演者の名前${i + 1}`)),
      },
      {
        ...stops[1],
        guests: Array.from({ length: 4 }, (_, i) => person(i, `出演者の名前${i + 1}`)),
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    await expect(within(canvasElement).getAllByTestId('talent-avatar')).toHaveLength(12);
  },
};

/** The same on a phone: the names go under the avatars, not into a narrow column beside them. */
export const ManyGuestsOnPhone: Story = {
  ...ManyGuests,
  globals: { viewport: { value: 'mobile1' } },
  play: async (context) => {
    await ManyGuests.play?.(context);
    const canvas = within(context.canvasElement);
    const [face] = canvas.getAllByTestId('talent-avatar');
    const [name] = canvas.getAllByRole('link');
    await expect(name.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      face.getBoundingClientRect().bottom - 8,
    );
  },
};

/** One artist's tour in English: no guests, and two days in one city. */
export const NoGuestsAndTwoDays: Story = {
  args: {
    labels: en.lives.detail.schedule,
    showCount: 3,
    stops: [
      {
        startDate: '2026-09-08',
        date: '09.08–09',
        weekday: 'Tue–Wed',
        city: 'Yokohama',
        venue: 'K-Arena Yokohama',
        guests: [],
      },
      {
        startDate: '2026-10-21',
        date: '10.21',
        weekday: 'Wed',
        city: 'Kobe',
        venue: 'GLION ARENA KOBE',
        guests: [],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Schedule 3 shows' })).toBeVisible();
    await expect(canvas.queryAllByRole('link')).toHaveLength(0);
  },
};

/** The same on a phone, where the longest date and weekday have the least room. */
export const TwoDaysOnPhone: Story = {
  ...NoGuestsAndTwoDays,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    for (const date of canvasElement.querySelectorAll('time')) {
      await expect(date.scrollWidth).toBeLessThanOrEqual(date.clientWidth);
    }
  },
};

/** A single stop, with a guest from outside the roster: a name, without a face or a link. */
export const OneStop: Story = {
  args: {
    showCount: 1,
    stops: [{ ...stops[0], guests: [{ id: null, name: 'TeddyLoid' }] }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: '日程 1公演' })).toBeVisible();
    await expect(canvas.getByText(/TeddyLoid/)).toBeVisible();
    await expect(canvas.queryAllByTestId('talent-avatar')).toHaveLength(0);
  },
};
