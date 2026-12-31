import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { FandomPulsePoint } from '@/domain/analytics';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { ViewsPerDay } from './ViewsPerDay';

/** `views.length` readings 12 hours apart, the last at 2026-12-03 21:00 UTC. */
const readings = (views: number[]): FandomPulsePoint[] =>
  views.map((viewsPerDay, index) => ({
    capturedAt: new Date(
      Date.UTC(2026, 11, 3, 21) - (views.length - 1 - index) * 12 * 3_600_000,
    ).toISOString(),
    viewsPerDay,
    likesPerDay: null,
    commentsPerDay: null,
    contributors: 9_000,
  }));

// Fifteen readings 12 hours apart: the first is the same sweep a week before the last.
const FIFTEEN = readings([
  26.8e6, 26.8e6, 25.1e6, 28.5e6, 30.7e6, 27.6e6, 25.9e6, 29.8e6, 32.0e6, 30.2e6, 33.3e6, 31.1e6,
  29.4e6, 27.1e6, 28.4e6,
]);

const meta = {
  title: 'Activity/ViewsPerDay',
  component: ViewsPerDay,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: { points: FIFTEEN, labels: ja.activity.pulse, locale: 'ja' },
} satisfies Meta<typeof ViewsPerDay>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A bar for each reading; the latest views per day and the change from a week before. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('views-per-day-headline')).toHaveTextContent(
      'ホロライブ全体で1日あたり2,840万回。1週間前より6%多い',
    );
    await expect(canvas.getAllByTestId('views-per-day-bar')).toHaveLength(15);
    await expect(canvas.queryByTestId('views-per-day-gap')).not.toBeInTheDocument();
  },
};

/** On a phone. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
};

/** Fewer views than a week before. */
export const Fewer: Story = {
  args: {
    points: readings([
      31e6, 30e6, 29e6, 28e6, 27e6, 26e6, 25e6, 24e6, 23e6, 22e6, 21e6, 20e6, 19e6, 18e6, 17e6,
    ]),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('views-per-day-headline')).toHaveTextContent(
      '1週間前より45%少ない',
    );
  },
};

/** Three days of readings: no reading a week before, so no comparison. */
export const NoWeekEarlier: Story = {
  args: { points: readings([20e6, 21e6, 22e6, 23e6, 24e6, 25e6]) },
  play: async ({ canvasElement }) => {
    const headline = within(canvasElement).getByTestId('views-per-day-headline');
    await expect(headline).toHaveTextContent('ホロライブ全体で1日あたり2,500万回。');
    await expect(headline).not.toHaveTextContent('1週間前');
  },
};

/**
 * Readings that aren't evenly spaced, as production once had (23 October to 3 December):
 * bars on a time axis, the long stretches as dashed lines, and no comparison.
 */
export const IrregularGaps: Story = {
  args: {
    points: (
      [
        ['2026-10-23T00:00:00Z', 21e6],
        ['2026-10-23T12:00:00Z', 26e6],
        ['2026-10-24T00:00:00Z', 22e6],
        ['2026-10-24T12:00:00Z', 27e6],
        ['2026-11-12T00:00:00Z', 23e6],
        ['2026-11-12T12:00:00Z', 28e6],
        ['2026-12-01T12:00:00Z', 29e6],
        ['2026-12-02T00:00:00Z', 24e6],
        ['2026-12-02T12:00:00Z', 30e6],
        ['2026-12-03T00:00:00Z', 25e6],
      ] as const
    ).map(([capturedAt, viewsPerDay]) => ({
      capturedAt,
      viewsPerDay,
      likesPerDay: null,
      commentsPerDay: null,
      contributors: 9_000,
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId('views-per-day-gap')).toHaveLength(2);
    await expect(canvas.getByTestId('views-per-day-caption')).toHaveTextContent(
      '10月23日から12月3日までの10回の記録',
    );
    await expect(canvas.getByTestId('views-per-day-headline')).not.toHaveTextContent('1週間前');
  },
};

/**
 * The latest sweep stopped part way (#412) and covered fewer videos, so its total is
 * low, with a reading of 0 before it: no comparison, and no bar for the 0.
 */
export const PartialSweep: Story = {
  args: {
    points: FIFTEEN.map((point, index) =>
      index === 13
        ? { ...point, viewsPerDay: 0, contributors: 0 }
        : index === 14
          ? { ...point, viewsPerDay: 14e6, contributors: 4_500 }
          : point,
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('views-per-day-headline')).not.toHaveTextContent('1週間前');
    const bars = canvas.getAllByTestId('views-per-day-bar');
    await expect(bars[13].style.height).toBe('0%');
  },
};

/** One reading: one bar and one date. */
export const SingleReading: Story = {
  args: { points: readings([18e6]) },
};

/** Boundary (#362): one reading in English, singular in the caption and the chart's label. */
export const SingleReadingInEnglish: Story = {
  args: { points: readings([18e6]), labels: en.activity.pulse, locale: 'en' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('views-per-day-bars')).toHaveAttribute(
      'aria-label',
      expect.stringMatching(/^Daily view gain at one reading, on /),
    );
    await expect(canvas.getByTestId('views-per-day-caption')).toHaveTextContent(
      /^One reading, on /,
    );
  },
};

/** No readings yet. */
export const Empty: Story = {
  args: { points: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('views-per-day-empty')).toBeVisible();
  },
};

/** English. */
export const English: Story = {
  args: { labels: en.activity.pulse, locale: 'en' },
};
