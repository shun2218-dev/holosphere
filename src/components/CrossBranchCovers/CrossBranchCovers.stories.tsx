import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { person } from '@/components/BranchPeople/branch-fixtures';
import ja from '@/i18n/dictionaries/ja.json';

import { CrossBranchCovers } from './CrossBranchCovers';

const PHONE = { viewport: { value: 'mobile1' } };

/** Real people, in the order given. */
const group = (
  branch: 'JP' | 'EN' | 'ID',
  versionCount: number,
  locale: 'ja' | 'en',
  ids: string[],
) => ({ branch, branchLabel: branch, versionCount, talents: ids.map((id) => person(id, locale)) });

const JP = [
  'kanata',
  'hakui-koyori',
  'momosuzu-nene',
  'marine',
  'murasaki-shion',
  'sakamata-chloe',
  'kazama-iroha',
  'minato-aqua',
  'miko',
  'laplus',
];

const meta = {
  title: 'Music/CrossBranchCovers',
  component: CrossBranchCovers,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: { groups: [], labels: ja.music.songHub.crossBranch },
} satisfies Meta<typeof CrossBranchCovers>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A song sung in JP, EN and ID: each branch with its アバター, in the order they first posted. */
export const Populated: Story = {
  args: {
    groups: [
      group('JP', 24, 'ja', JP),
      group('EN', 5, 'ja', ['mori-calliope', 'irys', 'hakos-baelz']),
      group('ID', 1, 'ja', ['moona-hoshinova']),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('ブランチごとに見る');
    const names = canvas.getAllByRole('heading', { level: 3 }).map((name) => name.textContent);
    await expect(names).toEqual(['JP', 'EN', 'ID']);
    await expect(canvas.getByTestId('cross-branch-JP')).toHaveTextContent('24本');
    const people = within(canvas.getByRole('list', { name: 'JP' })).getAllByRole('link');
    await expect(people).toHaveLength(10);
    await expect(people[0]).toHaveAccessibleName('天音かなた');
    await expect(people[0]).toHaveAttribute('href', '/ja/talents/kanata');
    // Eight in a row on a PC, five below that.
    const top = (index: number) => people[index].getBoundingClientRect().top;
    const inARow = window.innerWidth < 1024 ? 5 : 8;
    await expect(top(inARow - 1)).toBe(top(0));
    await expect(top(inARow)).toBeGreaterThan(top(0));
    // This is discovery, not a leaderboard.
    await expect(canvas.queryByText(/#1|1位/)).toBeNull();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

/** In English: one video reads "Videos: 1", with no plural to get wrong (#362). */
export const English: Story = {
  args: {
    labels: undefined,
    groups: [
      group('JP', 24, 'en', ['hoshimachi-suisei']),
      group('EN', 1, 'en', ['elizabeth-rose-bloodflame']),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('cross-branch-JP')).toHaveTextContent('Videos: 24');
    // On one line, beside the branch's name.
    await expect(canvas.getByText('Videos: 24').getBoundingClientRect().height).toBeLessThan(28);
    await expect(canvas.getByTestId('cross-branch-EN')).toHaveTextContent('Videos: 1');
  },
};

/** A song of one branch: the page passes no groups, and the whole section is absent. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('cross-branch')).toBeNull();
  },
};
