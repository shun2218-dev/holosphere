import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { NO_PICTURE, person } from '@/components/BranchPeople/branch-fixtures';
import { LIST_PAGE } from '@/components/ui/list-page';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { BranchCelebrations } from './BranchCelebrations';

const meta = {
  title: 'Branches/BranchCelebrations',
  component: BranchCelebrations,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: {
    labels: ja.branch.celebrations,
    celebrations: [
      {
        person: person('himemori-luna', 'ja'),
        day: '2027-01-04',
        date: '1月4日',
        what: 'デビュー7周年',
      },
      { person: person('pekora', 'ja'), day: '2027-01-12', date: '1月12日', what: '誕生日' },
    ],
  },
} satisfies Meta<typeof BranchCelebrations>;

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
    const [first] = within(canvasElement).getAllByRole('listitem');
    await expect(first).toHaveTextContent('1月4日姫森ルーナ デビュー7周年');
    await expect(within(first).getByRole('link', { name: '姫森ルーナ' })).toHaveAttribute(
      'href',
      '/ja/talents/himemori-luna',
    );
    await fits();
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

/** Both on one day, a long name and no アバター, on the narrowest phone. */
export const LongOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: {
    labels: en.branch.celebrations,
    celebrations: [
      {
        person: { ...NO_PICTURE, name: 'Elizabeth Rose Bloodflame' },
        day: '2026-12-31',
        date: 'Dec 31',
        what: 'Birthday and 12th debut anniversary',
      },
    ],
  },
  play: async () => fits(),
};

export const Empty: Story = {
  args: { celebrations: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};
