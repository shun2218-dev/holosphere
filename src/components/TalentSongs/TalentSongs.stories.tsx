import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { TalentSongs } from './TalentSongs';

const video = (id: string, title: string, viewCount: number | null = 12_704_000) => ({
  id,
  title,
  startedAt: '2025-03-05T12:00:00.000Z',
  viewCount,
});

const meta = {
  title: 'Talent/TalentSongs',
  component: TalentSongs,
  parameters: { layout: 'fullscreen' },
  args: {
    id: 'top-songs',
    heading: 'よく見られている歌',
    columns: 'three',
    locale: 'ja',
    labels: ja.music.card,
    videos: [
      video('8ZP5eqm4JqM', '強風オールバック (Cover)'),
      video('XZvQ8YB01UM', 'アイドル (cover)'),
      video('missing', 'ray (covered)'),
    ],
  },
  decorators: [
    (Story) => (
      <div className="bg-page p-5 text-ink md:p-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentSongs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {};

/** Four columns, a hidden view count ("—", never 0) and a very long title. */
export const HiddenViewsAndLongTitle: Story = {
  args: {
    columns: 'four',
    videos: [
      video('missing', 'とても長い曲名'.repeat(12), null),
      video('8ZP5eqm4JqM', '強風オールバック (Cover)'),
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('top-songs-views-missing')).toHaveTextContent(
      '—',
    );
  },
};

export const Empty: Story = {
  args: { videos: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('top-songs')).toBeNull();
  },
};
