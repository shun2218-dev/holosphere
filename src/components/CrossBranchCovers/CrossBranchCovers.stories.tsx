import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { CrossBranchCovers } from './CrossBranchCovers';

const meta = {
  title: 'Music/CrossBranchCovers',
  component: CrossBranchCovers,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    groups: [],
  },
} satisfies Meta<typeof CrossBranchCovers>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: a song sung in JP, EN, and ID — the colour relay across branches. */
export const Populated: Story = {
  args: {
    groups: [
      {
        branch: 'JP',
        branchLabel: 'JP',
        versionCount: 3,
        talents: [
          { id: 'suisei', name: 'Hoshimachi Suisei', color: '#5EB0E5' },
          { id: 'nene', name: 'Momosuzu Nene', color: '#f5a623' },
        ],
      },
      {
        branch: 'EN',
        branchLabel: 'EN',
        versionCount: 1,
        talents: [{ id: 'mori', name: 'Mori Calliope', color: '#e33' }],
      },
      {
        branch: 'ID',
        branchLabel: 'ID',
        versionCount: 1,
        talents: [{ id: 'moona', name: 'Moona Hoshinova', color: '#33e' }],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('cross-branch')).toBeVisible();
    // Branches in canonical order, each labelled.
    await expect(canvas.getByTestId('cross-branch-JP')).toHaveTextContent('Hoshimachi Suisei');
    await expect(canvas.getByTestId('cross-branch-EN')).toHaveTextContent('Mori Calliope');
    await expect(canvas.getByTestId('cross-branch-ID')).toHaveTextContent('Moona Hoshinova');
    // No rank/ordinal language anywhere — this is discovery, not a leaderboard.
    await expect(canvas.queryByText(/#1|1st|rank/i)).toBeNull();
  },
};

/** Empty: a single-branch song → the whole section is absent. */
export const Empty: Story = {
  args: { groups: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('cross-branch')).toBeNull();
  },
};

/** Edge: two branches, one with several singers and a version count above singers. */
export const EdgeCases: Story = {
  args: {
    groups: [
      {
        branch: 'JP',
        branchLabel: 'JP',
        versionCount: 4,
        talents: [
          { id: 'a', name: 'Talent A', color: '#f5a623' },
          { id: 'b', name: 'Talent B', color: '#5EB0E5' },
          { id: 'c', name: 'Talent C', color: '#8b5cf6' },
        ],
      },
      {
        branch: 'DEV_IS',
        branchLabel: 'DEV_IS',
        versionCount: 1,
        talents: [{ id: 'd', name: 'Talent D', color: '#10b981' }],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('cross-branch-JP')).toHaveTextContent('4 versions');
    await expect(canvas.getByTestId('cross-branch-DEV_IS')).toBeVisible();
  },
};

/** Japanese locale + dictionary labels. */
export const Localized: Story = {
  args: {
    labels: ja.music.songHub.crossBranch,
    groups: [
      {
        branch: 'JP',
        branchLabel: 'JP',
        versionCount: 2,
        talents: [{ id: 'suisei', name: '星街すいせい', color: '#5EB0E5' }],
      },
      {
        branch: 'EN',
        branchLabel: 'EN',
        versionCount: 1,
        talents: [{ id: 'mori', name: '森カリオペ', color: '#e33' }],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('支部を越えて歌われた曲')).toBeVisible();
    await expect(canvas.getByTestId('cross-branch-JP')).toHaveTextContent('2本');
  },
};
