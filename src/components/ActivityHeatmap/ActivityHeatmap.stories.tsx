import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import type { ActivityHeatmap as ActivityHeatmapData } from '@/domain/heatmap';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { ActivityHeatmap } from './ActivityHeatmap';

/** A grid from a count for each weekday (Monday first) and hour. */
const grid = (count: (weekday: number, hour: number) => number): ActivityHeatmapData => {
  const cells = [];
  let maxStreamCount = 0;
  for (let weekday = 0; weekday < 7; weekday += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      const streamCount = count(weekday, hour);
      maxStreamCount = Math.max(maxStreamCount, streamCount);
      cells.push({ weekday, hour, streamCount, liveMinutes: 0 });
    }
  }
  return { cells, maxStreamCount, maxLiveMinutes: 0, utcOffsetMinutes: 540 };
};

// Quiet in the early morning, busiest at 22:00 on every day, and most on Saturday.
const HOUR_SHAPE = [
  0.55, 0.4, 0.28, 0.18, 0.12, 0.1, 0.12, 0.16, 0.2, 0.24, 0.3, 0.34, 0.4, 0.38, 0.36, 0.38, 0.42,
  0.5, 0.6, 0.7, 0.8, 0.9, 1, 0.82,
];
const DAY_SIZE = [12_948, 13_253, 13_427, 13_898, 13_651, 15_405, 14_248];
const EVERY_DAY_22 = grid((weekday, hour) =>
  Math.round((DAY_SIZE[weekday] / 10.5) * HOUR_SHAPE[hour]),
);

const meta = {
  title: 'Activity/ActivityHeatmap',
  component: ActivityHeatmap,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: {
    heatmap: EVERY_DAY_22,
    computedAt: '2026-12-03T18:00:00Z',
    labels: ja.activity.heatmap,
    locale: 'ja',
  },
} satisfies Meta<typeof ActivityHeatmap>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The same busiest hour on every day: 「どの曜日も22時台」. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('heatmap-headline')).toHaveTextContent(
      '配信がいちばん多いのは 土曜。時間はどの曜日も 22時台',
    );
    await userEvent.hover(canvas.getAllByTestId('heatmap-cell-5-22')[0]);
    await expect(canvas.getByTestId('heatmap-readout')).toHaveTextContent('土曜 22時台・');
  },
};

/** The keyboard: one tab stop, then the arrow keys move between squares and show the count. */
export const Keyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.tab();
    const start = canvas.getAllByTestId('heatmap-cell-5-22')[0];
    await expect(start).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(canvas.getAllByTestId('heatmap-cell-5-21')[0]).toHaveFocus();
    await expect(canvas.getByTestId('heatmap-readout')).toHaveTextContent('土曜 21時台・');
  },
};

/** Two weekdays tie for the most streams: both are named. */
export const TiedDays: Story = {
  args: {
    heatmap: grid((weekday, hour) => Math.round((weekday >= 5 ? 200 : 100) * HOUR_SHAPE[hour])),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('heatmap-headline')).toHaveTextContent(
      '配信がいちばん多いのは 土曜、日曜。',
    );
  },
};

/** On a phone: hours down, weekdays across. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('heatmap-grid-phone')).toBeVisible();
    await expect(within(canvasElement).getByTestId('heatmap-grid-pc')).not.toBeVisible();
  },
};

/** The days differ: the sentence names the busiest square instead. */
export const DaysDiffer: Story = {
  args: {
    heatmap: grid((weekday, hour) =>
      weekday === 5 ? (hour === 13 ? 900 : 100) : hour === 22 ? 400 : 50,
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('heatmap-headline')).toHaveTextContent(
      'いちばん多い時間は 土曜13時台',
    );
  },
};

/**
 * Every day is busiest at 22:00, but Sunday is as busy at 21:00: no single hour is
 * Sunday's busiest, so the sentence names the busiest square rather than 「どの曜日も」.
 */
export const TiedHours: Story = {
  args: {
    heatmap: grid((weekday, hour) =>
      hour === 22 || (weekday === 6 && hour === 21) ? 300 + weekday * 10 : 60,
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('heatmap-headline')).not.toHaveTextContent('どの曜日も');
    await expect(canvas.getByTestId('heatmap-headline')).toHaveTextContent('いちばん多い時間は');
    // Every square is named with its count.
    await expect(canvas.getByRole('gridcell', { name: '日曜 21時台・360本' })).toBeInTheDocument();
  },
};

/** A single stream: one square lit. */
export const SingleStream: Story = {
  args: {
    heatmap: grid((weekday, hour) => (weekday === 2 && hour === 20 ? 1 : 0)),
    computedAt: null,
  },
};

/** No streams yet. */
export const Empty: Story = {
  args: { heatmap: grid(() => 0) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('heatmap-empty')).toBeVisible();
  },
};

/** English. */
export const English: Story = {
  args: { labels: en.activity.heatmap, locale: 'en' },
};
