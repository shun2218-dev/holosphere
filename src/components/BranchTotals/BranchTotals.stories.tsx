import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { LIST_PAGE } from '@/components/ui/list-page';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { BranchTotals } from './BranchTotals';

const meta = {
  title: 'Branches/BranchTotals',
  component: BranchTotals,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: {
    label: ja.branch.totals.aria,
    note: ja.branch.airtimeNote,
    totals: [
      { id: 'streams', label: ja.branch.totals.streams, value: '70,857本' },
      { id: 'airtime', label: ja.branch.totals.airtime, value: '161,277時間' },
    ],
  },
} satisfies Meta<typeof BranchTotals>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: 'mobile2' } };
const SMALL_PHONE = { viewport: { value: 'mobile1' } };

/** Nothing is wider than the screen. */
async function fits() {
  const { scrollWidth, clientWidth } = document.documentElement;
  await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('branch-total-streams')).toHaveTextContent('70,857本');
    await expect(canvas.getByText(ja.branch.airtimeNote)).toBeVisible();
    await fits();
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

/** Nothing counted yet: zeros, not blanks. */
export const Zero: Story = {
  args: {
    totals: [
      { id: 'streams', label: ja.branch.totals.streams, value: '0本' },
      { id: 'airtime', label: ja.branch.totals.airtime, value: '0分' },
    ],
  },
};

/** Very large numbers in English, on the narrowest phone (#457). */
export const VeryLargeOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: {
    label: en.branch.totals.aria,
    note: en.branch.airtimeNote,
    totals: [
      { id: 'streams', label: en.branch.totals.streams, value: '1,234,567' },
      { id: 'airtime', label: en.branch.totals.airtime, value: '1,666,667h' },
    ],
  },
  play: async () => fits(),
};
