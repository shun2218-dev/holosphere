import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { formatDuration } from '@/utils/format';

import { type BranchStat, BranchStats } from './BranchStats';

const DICT = { ja, en };

/** The three numbers as the branch page builds them. */
function stats(locale: Locale, members: number, streams: number, minutes: number): BranchStat[] {
  const t = DICT[locale].branch;
  const number = new Intl.NumberFormat(locale);
  return [
    { id: 'members', label: t.statMembers, value: number.format(members) },
    { id: 'streams', label: t.statStreams, value: number.format(streams) },
    {
      id: 'airtime',
      label: t.statAirtime,
      value: formatDuration(minutes, locale),
      note: t.airtimeNote,
    },
  ];
}

/** Every number stays inside its card, on one line (#457). */
async function fitsItsCards(canvasElement: HTMLElement) {
  const section = within(canvasElement).getByTestId('branch-stats');
  for (const value of within(section).getAllByTestId(/^branch-stat-/)) {
    await expect(value.scrollWidth).toBeLessThanOrEqual(value.clientWidth);
    const lineHeight = Number.parseFloat(getComputedStyle(value).lineHeight);
    await expect(value.getBoundingClientRect().height).toBeLessThan(lineHeight * 1.5);
  }
  await expect(canvasElement.ownerDocument.documentElement.scrollWidth).toBeLessThanOrEqual(
    canvasElement.ownerDocument.documentElement.clientWidth,
  );
}

const meta = {
  title: 'Branches/BranchStats',
  component: BranchStats,
  decorators: [
    (Story) => (
      // The page's own gutters (`PageContainer`), so the widths are the page's.
      <div className="mx-auto flex w-full max-w-[1280px] flex-col px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  parameters: { fullWidth: true },
  args: {
    ariaLabel: ja.branch.activityHeading,
    // hololive JP-sized: the total that ran out of its card as 「159815h 41m」 (#457).
    stats: stats('ja', 56, 81_234, 9_588_941),
  },
  play: ({ canvasElement }) => fitsItsCards(canvasElement),
} satisfies Meta<typeof BranchStats>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A large branch: from 100 hours, the total is in whole hours (`formatDuration`). */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('branch-stat-airtime')).toHaveTextContent('159,816時間');
    await expect(canvas.getByTestId('branch-stat-streams')).toHaveTextContent('81,234');
    await expect(canvas.getByText(ja.branch.airtimeNote)).toBeVisible();
    await fitsItsCards(canvasElement);
  },
};

export const English: Story = {
  args: { ariaLabel: en.branch.activityHeading, stats: stats('en', 56, 81_234, 9_588_941) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('branch-stat-airtime')).toHaveTextContent(
      '159,816h',
    );
    await fitsItsCards(canvasElement);
  },
};

/** A small total keeps its minutes: 「58時間28分」. */
export const UnderAHundredHours: Story = {
  args: { stats: stats('ja', 2, 41, 3508) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('branch-stat-airtime')).toHaveTextContent(
      '58時間28分',
    );
    await fitsItsCards(canvasElement);
  },
};

/** Members but no streams recorded yet: zeros, not blanks. */
export const NoStreams: Story = {
  args: { stats: stats('ja', 3, 0, 0) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('branch-stat-streams')).toHaveTextContent('0');
    await expect(canvas.getByTestId('branch-stat-airtime')).toHaveTextContent('0分');
  },
};

/** A very large total at 320px: the cards stand one under the other and it fits (#457). */
export const VeryLargeOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { stats: stats('ja', 1_234, 1_234_567, 99_999_999) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('branch-stat-airtime')).toHaveTextContent(
      '1,666,667時間',
    );
    await fitsItsCards(canvasElement);
  },
};

/** The same in English at 320px. */
export const VeryLargeOnAPhoneEnglish: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    ariaLabel: en.branch.activityHeading,
    stats: stats('en', 1_234, 1_234_567, 99_999_999),
  },
};
