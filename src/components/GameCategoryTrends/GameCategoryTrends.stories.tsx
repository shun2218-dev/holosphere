import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, fireEvent, userEvent, within } from 'storybook/test';

import { buildCategoryTrends, groupCategoryTrends } from '@/domain/tag/category-trends';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import type { Stream } from '@/domain/types';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { GameCategoryTrends } from './GameCategoryTrends';

// The component takes the prebuilt trends (as the pages compute them server-side).
const trendsOf = (streams: readonly Stream[]) => ({
  week: buildCategoryTrends(streams, 'week'),
  month: buildCategoryTrends(streams, 'month'),
  year: buildCategoryTrends(streams, 'year'),
});
const groupsOf = (streams: readonly Stream[]) => {
  const { week, month, year } = trendsOf(streams);
  return {
    week: groupCategoryTrends(week),
    month: groupCategoryTrends(month),
    year: groupCategoryTrends(year),
  };
};

/** Nine years of every category, in amounts that rise and fall. */
const HISTORY: Stream[] = Array.from({ length: 110 }, (_, month) =>
  STREAM_CATEGORIES.flatMap((category, index) =>
    Array.from(
      { length: Math.round((1 + month / 12) * (1.2 + Math.sin(month * (index + 1)))) },
      (_unused, n) => ({
        id: `${month}-${category}-${n}`,
        title: '',
        hostId: 'x',
        startedAt: new Date(Date.UTC(2017, 8 + month, 1 + ((n * 7 + index) % 28))).toISOString(),
        durationMin: 30 + index * 20,
        kind: 'solo' as const,
        participantIds: ['x'],
        tags: [category],
      }),
    ),
  ),
).flat();

/** Three months of 60 minutes, an unknown length and 120 minutes. */
const UNKNOWN: Stream[] = [60, 0, 120].map((durationMin, month) => ({
  ...HISTORY[0],
  id: `unknown-${month}`,
  startedAt: new Date(Date.UTC(2026, month, 10)).toISOString(),
  durationMin,
  tags: ['other'],
}));

const meta = {
  title: 'Visualizations/GameCategoryTrends',
  component: GameCategoryTrends,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="p-5">
        <Story />
      </div>
    ),
  ],
  args: {
    trendsByGranularity: trendsOf(HISTORY),
    locale: 'en',
    labels: en.categoryTrends.chart,
  },
} satisfies Meta<typeof GameCategoryTrends>;

export default meta;
type Story = StoryObj<typeof meta>;

/** All ten categories, as on a talent's page. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img')).toBeInTheDocument();
    await expect(canvas.queryByTestId('trends-outline')).toBeNull();
    for (const button of canvas.getAllByRole('button')) {
      const { width, height } = button.getBoundingClientRect();
      await expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }
  },
};

export const Japanese: Story = {
  args: { locale: 'ja', labels: ja.categoryTrends.chart },
};

export const Yearly: Story = {
  args: { initialGranularity: 'year' },
};

export const Weekly: Story = {
  args: { initialGranularity: 'week' },
};

/** The five groups of `/tags`. Focus on the chart shows a point's details. */
export const Groups: Story = {
  args: {
    trendsByGranularity: groupsOf(HISTORY),
    grouped: true,
    locale: 'ja',
    labels: ja.categoryTrends.chart,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('trends-outline')).toBeInTheDocument();
    // The theme's page colour is the one that the separators use.
    const separator = canvas.getByTestId('trends-separator-rest');
    await expect(getComputedStyle(canvas.getByTestId('trends-plot')).backgroundColor).toBe(
      getComputedStyle(separator).stroke,
    );

    const slider = canvas.getByRole<HTMLInputElement>('slider');
    slider.focus();
    await expect(slider.value).toBe('109');
    const focus = getComputedStyle(canvas.getByTestId('trends-focus'));
    await expect([focus.outlineStyle, focus.outlineWidth]).toEqual(['solid', '2px']);
    await expect(canvas.getByTestId('trends-tooltip')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByTestId('trends-tooltip')).toBeNull();

    // Scrolling the page and pinching to zoom both work from the chart.
    const { touchAction } = getComputedStyle(canvas.getByTestId('trends-overlay'));
    await expect(touchAction.split(' ').toSorted()).toEqual(['pan-y', 'pinch-zoom']);
  },
};

/** Nine years of weeks on a phone: thinner lines, or they hide the thin bands. */
export const WeeklyGroups: Story = {
  args: { ...Groups.args, initialGranularity: 'week' },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const width = () => getComputedStyle(canvas.getByTestId('trends-outline')).strokeWidth;
    await expect(window.innerWidth).toBeLessThan(768);
    await expect(width()).toBe('0.5px');
    await userEvent.click(canvas.getByTestId('trends-granularity-month'));
    await expect(width()).toBe('1.5px');
  },
};

/** On a tablet, they are a little wider. */
export const WeeklyGroupsOnATablet: Story = {
  ...WeeklyGroups,
  globals: { viewport: { value: 'tablet', isRotated: false } },
  play: async ({ canvasElement }) => {
    const outline = within(canvasElement).getByTestId('trends-outline');
    await expect(window.innerWidth).toBeGreaterThanOrEqual(768);
    await expect(window.innerWidth).toBeLessThan(1024);
    await expect(getComputedStyle(outline).strokeWidth).toBe('1px');
  },
};

const checkUnknown: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByTestId('trends-metric-minutes'));
  const slider = canvas.getByRole<HTMLInputElement>('slider');
  slider.focus();
  // Testing Library's arrow keys don't move a range.
  await fireEvent.change(slider, { target: { value: '1' } });
  await expect(canvas.getByTestId('trends-tooltip')).toHaveTextContent(/—.*—$/);
  const note = canvas.getByTestId('trends-time-note');
  await expect(note).toBeVisible();
  await expect(slider).toHaveAccessibleDescription(note.textContent ?? '');

  // Nothing is drawn at the unknown month, but the months beside it are.
  const band = canvas.getByTestId<SVGPathElement & HTMLElement>(/^trends-band-/);
  const fills = (x: number) => band.isPointInFill(new DOMPoint(x, 990));
  await expect([100, 500, 900].map(fills)).toEqual([true, false, true]);
};

/** The middle month's length is unknown: a gap and "—", never 0. */
export const UnknownMonth: Story = {
  args: { trendsByGranularity: trendsOf(UNKNOWN) },
  play: checkUnknown,
};

export const UnknownMonthInGroups: Story = {
  args: { ...Groups.args, trendsByGranularity: groupsOf(UNKNOWN) },
  play: checkUnknown,
};

/** Every length is unknown: there's no airtime chart, and the table doesn't say 0. */
export const AllUnknown: Story = {
  args: {
    ...Groups.args,
    trendsByGranularity: groupsOf(UNKNOWN.map((stream) => ({ ...stream, durationMin: 0 }))),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('trends-metric-minutes'));
    await expect(canvas.getByTestId('trends-empty')).toBeVisible();
    await expect(canvas.getByRole('table')).toHaveTextContent('3配信—時間不明');
  },
};

/** 232px of chart, as on a 320px screen: no sideways scrolling or overlapping years. */
export const NarrowGroups: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  args: { ...Groups.args, locale: 'en', labels: en.categoryTrends.chart },
  decorators: [
    (Story) => (
      <div style={{ width: 280 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chart = canvas.getByTestId('category-trends');
    await expect(chart.scrollWidth).toBeLessThanOrEqual(280);
    // The story's screen can be wide, so check the labels that a phone shows.
    const labels = [...canvas.getByTestId('trends-years').children].filter(
      (label) => !label.classList.contains('max-sm:hidden'),
    );
    await expect(labels.length).toBeGreaterThan(2);
    const boxes = labels.map((label) => label.getBoundingClientRect());
    for (const [index, box] of boxes.slice(1).entries()) {
      await expect(box.left).toBeGreaterThan(boxes[index].right);
    }
  },
};

/** 182px of chart, as on a talent's page on a 320px screen: the buttons wrap. */
export const NarrowTalentPage: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  decorators: [
    (Story) => (
      <div style={{ width: 230 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('trends-plot').clientWidth).toBe(182);
    const chart = canvas.getByTestId('category-trends').getBoundingClientRect();
    for (const button of canvas.getAllByRole('button')) {
      await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(chart.right);
    }
    const years = [...canvas.getByTestId('trends-years').children]
      .filter((label) => !label.classList.contains('max-sm:hidden'))
      .map((label) => label.getBoundingClientRect());
    await expect(years.length).toBeGreaterThan(1);
    for (const [index, box] of years.slice(1).entries()) {
      await expect(box.left).toBeGreaterThan(years[index].right);
    }
  },
};

/** Only Shorts and the other categories: the legend names nothing else. */
export const TwoGroups: Story = {
  args: {
    ...Groups.args,
    trendsByGranularity: groupsOf(
      HISTORY.filter(({ tags }) => ['shorts', 'cover', 'other'].includes(tags[0])),
    ),
  },
  play: async ({ canvasElement }) => {
    const legend = within(canvasElement).getByTestId('trends-legend');
    await expect(legend.children).toHaveLength(2);
  },
};

export const Empty: Story = {
  args: { trendsByGranularity: trendsOf([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('trends-empty')).toBeInTheDocument();
  },
};

/** A single stream gives one bucket, which is too little for a chart. */
export const SingleBucket: Story = {
  args: { trendsByGranularity: trendsOf(HISTORY.slice(0, 1)) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('trends-empty')).toBeInTheDocument();
  },
};
