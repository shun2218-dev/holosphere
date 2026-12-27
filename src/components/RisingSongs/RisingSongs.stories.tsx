import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { RisingSongs } from './RisingSongs';

const song = (title: string, gain: string) => ({
  songKey: title,
  title,
  href: '/ja/music/songs/x',
  gain,
});

const meta = {
  title: 'Music/RisingSongs',
  component: RisingSongs,
  parameters: { nextjs: { appDirectory: true } },
  args: {
    heading: 'いま伸びている歌',
    note: '各曲の最新の記録までの、最大7日間に増えた再生数です。2026年10月25日に集計。',
    songs: [],
    empty: ja.home.risingEmpty,
  },
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RisingSongs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  args: {
    songs: [
      song('ハートにピース', '+101.5万回'),
      song('きゃぴ', '+63万回'),
      song('ビビデバ', '+53.8万回'),
    ],
  },
};

/** One long title and no date. */
export const LongTitle: Story = {
  args: {
    note: null,
    songs: [song('とても長い曲名がここに入っても数字を押し出さずに省略されます', '+1.2万回')],
  },
};

/** No song gained views: one line, and no note about the numbers. */
export const Empty: Story = {
  args: { songs: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('いま伸びている歌');
    await expect(canvas.getByText('現在、再生数が伸びている歌はありません。')).toBeVisible();
    await expect(canvas.queryByText(/に集計/)).toBeNull();
  },
};

export const EmptyEnglish: Story = {
  args: { songs: [], heading: en.home.risingHeading, empty: en.home.risingEmpty },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Songs gaining views',
    );
    await expect(canvas.getByText('No songs are gaining views right now.')).toBeVisible();
  },
};
