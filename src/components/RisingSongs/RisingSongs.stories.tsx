import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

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
    heading: '再生数が伸びている歌',
    note: '各曲の最新の記録までの最大7日間に増えた再生数。2026年10月25日に集計',
    songs: [],
  },
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-ink">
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
      song('ハートにピース', '＋101.5万回'),
      song('きゃぴ', '＋63万回'),
      song('ビビデバ', '＋53.8万回'),
    ],
  },
};

/** One long title and no date. */
export const LongTitle: Story = {
  args: {
    note: null,
    songs: [song('とても長い曲名がここに入っても数字を押し出さずに省略されます', '＋1.2万回')],
  },
};

export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('rising-songs')).toBeNull();
  },
};
