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

/**
 * Each hour label under the PC grid starts where its column of squares starts (#450),
 * and none runs into the totals on the right.
 */
const expectHoursOverColumns = async (canvasElement: HTMLElement, hours: HTMLElement) => {
  const canvas = within(canvasElement);
  const totals = canvas.getByTestId('heatmap-total-0').getBoundingClientRect();
  const labels = [...hours.children].filter(
    (label): label is HTMLElement => label instanceof HTMLElement && label.offsetWidth > 0,
  );
  await expect(labels.length).toBeGreaterThan(0);
  for (const label of labels) {
    const hour = Number(label.style.gridColumnStart) - 1;
    const square = canvas.getAllByTestId(`heatmap-cell-0-${hour}`)[0].getBoundingClientRect();
    // The text itself, not the grid item: the item ends at its column's edge even when
    // its unwrapped text runs on past it.
    const range = document.createRange();
    range.selectNodeContents(label);
    const text = range.getBoundingClientRect();
    await expect(Math.abs(text.left - square.left)).toBeLessThan(1);
    await expect(text.right).toBeLessThanOrEqual(totals.left);
  }
};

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
      '配信がいちばん多いのは土曜。時間はどの曜日も22時台',
    );
    await userEvent.hover(canvas.getAllByTestId('heatmap-cell-5-22')[0]);
    await expect(canvas.getByTestId('heatmap-readout')).toHaveTextContent('土曜 22時台・');
    // 0・6・12・18・23時, each over its own column (#450).
    const hours = canvas.getByTestId('heatmap-axis-pc-hours');
    await expect(hours).toHaveTextContent('0時6時12時18時23時');
    await expectHoursOverColumns(canvasElement, hours);
  },
};

/** Edge: the narrowest PC width (768): the labels still sit over their columns, and 「23時」 stays clear of the totals. */
export const Tablet: Story = {
  // The preset 'tablet' is 834px wide; the PC layout starts at 768px (md).
  parameters: {
    viewport: {
      options: {
        pcNarrowest: { name: 'PC, narrowest', styles: { width: '768px', height: '1024px' } },
      },
    },
  },
  globals: { viewport: { value: 'pcNarrowest', isRotated: false } },
  play: async ({ canvasElement }) => {
    await expectHoursOverColumns(
      canvasElement,
      within(canvasElement).getByTestId('heatmap-axis-pc-hours'),
    );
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
      '配信がいちばん多いのは土曜、日曜。',
    );
  },
};

/** On a phone: hours down, weekdays across. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('heatmap-grid-phone')).toBeVisible();
    await expect(within(canvasElement).getByTestId('heatmap-grid-pc')).not.toBeVisible();
    // The second sentence starts its own line, not in the middle of a word.
    const headline = within(canvasElement).getByTestId('heatmap-headline');
    const hour = within(canvasElement).getByTestId('heatmap-headline-hour');
    await expect(hour.getClientRects()).toHaveLength(1);
    await expect(hour.getBoundingClientRect().left).toBe(headline.getBoundingClientRect().left);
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
      'いちばん多い時間は土曜13時台',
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

/** Boundary (#362): one stream in English reads "1 stream", in the readout and the day's total. */
export const SingleStreamInEnglish: Story = {
  args: {
    heatmap: grid((weekday, hour) => (weekday === 2 && hour === 20 ? 1 : 0)),
    computedAt: null,
    labels: en.activity.heatmap,
    locale: 'en',
    timeZone: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The PC grid and the phone grid both have the square; only one of them is shown.
    const shown = canvas.getAllByTestId('heatmap-cell-2-20').find((cell) => cell.checkVisibility());
    await expect(shown).toBeDefined();
    await userEvent.hover(shown as HTMLElement);
    await expect(canvas.getByTestId('heatmap-readout')).toHaveTextContent(
      /^Wednesday 20:00 · 1 stream$/,
    );
    // The day's total is in the PC grid only.
    const total = canvas.getByTestId('heatmap-total-2');
    if (total.checkVisibility()) await expect(total).toHaveTextContent(/1\s?stream$/);
  },
};

/** The same on a phone: the phone grid's square gives the singular readout. */
export const SingleStreamInEnglishOnAPhone: Story = {
  ...SingleStreamInEnglish,
  globals: { viewport: { value: 'mobile1' } },
};

/** No streams yet. */
export const Empty: Story = {
  args: { heatmap: grid(() => 0) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('heatmap-empty')).toBeVisible();
  },
};

/**
 * English, as the server sends it, for a viewer on Japan's clock or without JavaScript:
 * Japan time only, in the same layout as before #431 (#449 review). Nothing is kept for
 * the viewer's clock: the head script didn't mark `<html>`.
 */
export const English: Story = {
  args: { labels: en.activity.heatmap, locale: 'en', timeZone: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('heatmap-headline-local')).not.toBeVisible();
    await expect(canvas.getByTestId('heatmap-local-caption')).not.toBeVisible();
    await expect(canvas.getByTestId('heatmap-axis-pc-other')).not.toBeVisible();
    await expect(canvas.queryByTestId('heatmap-local-hour-0')).not.toBeVisible();
    // Japan's hours, each over its own column (#450).
    await expectHoursOverColumns(canvasElement, canvas.getByTestId('heatmap-axis-pc-hours'));
  },
};

/**
 * #431 (HT-pc): a viewer in New York. The squares stay Japan's; the busiest hour and
 * a second row of hours are added on their clock.
 */
export const EnglishInNewYork: Story = {
  args: { ...English.args, timeZone: 'America/New_York' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 8 AM in winter, 9 AM with daylight saving time.
    await expect(canvas.getByTestId('heatmap-headline-local')).toHaveTextContent(
      /^22:00 in Japan is [89]\sAM for you\.$/,
    );
    const local = canvas.getByTestId('heatmap-local-axis-pc');
    await expect(local).toBeVisible();
    // Both rows line up with the squares, as the Japan-only row does (#449, #450).
    await expectHoursOverColumns(canvasElement, local.parentElement?.children[1] as HTMLElement);
    await expectHoursOverColumns(canvasElement, local);
    await expect(canvas.getByTestId('heatmap-local-caption')).toHaveTextContent(
      /‹ is the day before: Monday 6:00 in Japan is Sunday [45]\sPM for you\./,
    );
  },
};

/** The same on a phone (HT-sp): the viewer's hours in a column on the right. */
export const EnglishInNewYorkPhone: Story = {
  args: EnglishInNewYork.args,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('heatmap-local-hour-0')).toHaveTextContent(/AM ‹$/);
    await expect(canvas.getByTestId('heatmap-local-hour-22')).toBeVisible();
    // Still fits: the extra column doesn't push the grid sideways.
    const grid = canvas.getByTestId('heatmap-grid-phone');
    await expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth);
  },
};

/** Edge: the days differ, and the viewer is ahead of Japan (Auckland): the day after. */
export const EnglishAheadDaysDiffer: Story = {
  args: {
    ...EnglishInNewYork.args,
    heatmap: DaysDiffer.args?.heatmap,
    timeZone: 'Pacific/Auckland',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('heatmap-headline-local')).toHaveTextContent(
      /in Japan is Saturday [45]\sPM for you\.$/,
    );
    await expect(canvas.getByTestId('heatmap-local-caption')).toHaveTextContent(
      '› is the day after',
    );
    // The busiest hour (13) is labelled in its place, on the same line as the others.
    const axis = canvas.getByTestId('heatmap-local-axis-pc');
    // 12:00 and 13:00 in Japan: 4 PM and 5 PM in Auckland (3 and 4 PM in winter).
    await expect(axis).toHaveTextContent(/4p5p|3p4p/);
    await expect(axis.getBoundingClientRect().height).toBeLessThan(24);
  },
};

/** Edge: Darwin, half an hour ahead of Japan. No label crosses a day, so no mark is explained. */
export const EnglishDarwin: Story = {
  args: { ...English.args, timeZone: 'Australia/Darwin' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('heatmap-local-caption')).not.toHaveTextContent(/[‹›]/);
    await expect(canvas.getByTestId('heatmap-headline-local')).toHaveTextContent(
      /10:30\sPM for you\.$/,
    );
  },
};

/** Edge: Sydney, 1 or 2 hours ahead: only the busiest hour's label crosses a day, in summer. */
export const EnglishSydney: Story = {
  args: { ...English.args, timeZone: 'Australia/Sydney' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const axis = canvas.getByTestId('heatmap-local-axis-pc');
    const caption = canvas.getByTestId('heatmap-local-caption');
    // The caption explains a mark only when one is on screen.
    await expect(/[‹›]/.test(axis.textContent ?? '')).toBe(/[‹›]/.test(caption.textContent ?? ''));
  },
};

/** The same at a tablet width (768): the label beside the busiest one is left out. */
export const EnglishInNewYorkTablet: Story = {
  args: EnglishInNewYork.args,
  globals: { viewport: { value: 'tablet' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The caption's example is an hour shown at this width (#449 review): it explains
    // the mark only when a label on screen carries one.
    const axis = canvas.getByTestId('heatmap-local-axis-pc');
    const caption = canvas.getByTestId('heatmap-local-caption');
    await expect(/[‹›]/.test(caption.innerText)).toBe(/[‹›]/.test(axis.innerText));
    for (const time of caption.innerText.match(/is \w+ (\d+\s[AP]M) for you/g) ?? []) {
      const hour = time.match(/(\d+)\s([AP])M/);
      if (hour) await expect(axis.innerText).toContain(`${hour[1]}${hour[2].toLowerCase()}`);
    }
  },
};

/**
 * Before hydration, for a viewer whose clock differs from Japan's: the head script has
 * marked `<html>`, so the column and rows for their clock are there, empty (#449 review).
 */
export const EnglishRoomBeforeHydration: Story = {
  args: English.args,
  globals: { viewport: { value: 'mobile1' } },
  beforeEach: () => {
    document.documentElement.setAttribute('data-viewer-zone', 'other');
    return () => document.documentElement.removeAttribute('data-viewer-zone');
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('heatmap-local-hour-0')).toBeVisible();
    await expect(canvas.getByTestId('heatmap-local-hour-0')).toBeEmptyDOMElement();
    // The line under the headline keeps its two lines, so filling it moves nothing.
    const local = canvas.getByTestId('heatmap-headline-local');
    await expect(local).toBeEmptyDOMElement();
    await expect(local.getBoundingClientRect().height).toBeGreaterThan(40);
  },
};

/** Edge: a half-hour zone (India). */
export const EnglishHalfHour: Story = {
  args: { ...English.args, timeZone: 'Asia/Kolkata' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('heatmap-headline-local')).toHaveTextContent(
      /6:30\sPM for you\.$/,
    );
  },
};
