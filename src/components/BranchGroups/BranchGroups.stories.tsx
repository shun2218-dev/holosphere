import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { groupsOfBranch, NO_PICTURE } from '@/components/BranchPeople/branch-fixtures';
import { LIST_PAGE } from '@/components/ui/list-page';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { BranchGroups } from './BranchGroups';

const meta = {
  title: 'Branches/BranchGroups',
  component: BranchGroups,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: { groups: groupsOfBranch('JP', 'ja'), labels: ja.branch.groups },
} satisfies Meta<typeof BranchGroups>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: 'mobile2' } };
const SMALL_PHONE = { viewport: { value: 'mobile1' } };

/** Nothing is wider than the screen. */
async function fits() {
  const { scrollWidth, clientWidth } = document.documentElement;
  await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

/** JP, the largest. Fubuki is in both groups (#654). */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const names = canvas.getAllByRole('heading', { level: 3 });
    await expect(names).toHaveLength(11);
    await expect(within(names[0]).getByRole('link')).toHaveAttribute(
      'href',
      '/ja/talents?group=gen0',
    );
    for (const id of ['gen1', 'gamers']) {
      const group = within(canvas.getByTestId(`branch-group-${id}`));
      await expect(group.getByRole('link', { name: '白上フブキ' })).toBeVisible();
      await expect(group.getByText('2018')).toBeVisible();
    }
    await fits();
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

/** ID, the smallest. */
export const Few: Story = { args: { groups: groupsOfBranch('ID', 'ja') } };

export const FewPhone: Story = { ...Few, globals: PHONE };

/** The longest group's name in English, on the narrowest phone. */
export const EnglishOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: { groups: groupsOfBranch('JP', 'en').slice(-2), labels: en.branch.groups },
  play: async () => fits(),
};

/** A group with a longer name than any, and one person without a アバター. */
export const LongNameWithoutPicture: Story = {
  globals: SMALL_PHONE,
  args: {
    groups: [
      {
        id: 'invented',
        name: 'とても長い名前の架空のグループ★まわり隊！',
        year: '2030',
        href: '/ja/talents',
        members: [NO_PICTURE],
      },
    ],
  },
  play: async () => fits(),
};

export const Empty: Story = {
  args: { groups: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};
