import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { type RecentVideoItem, RecentVideos } from './RecentVideos';

const video = (overrides: Partial<RecentVideoItem> = {}): RecentVideoItem => ({
  id: 'dQw4w9WgXcQ',
  title: '【MINECRAFT】Building the new base!',
  startedAt: '2026-06-14T12:00:00.000Z',
  durationMin: 127,
  tags: ['game'],
  ...overrides,
});

const meta = {
  title: 'Talents/RecentVideos',
  component: RecentVideos,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
  args: {
    videos: [video()],
    talentColor: '#5EB0E5',
    locale: 'en' as const,
  },
} satisfies Meta<typeof RecentVideos>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: a full row of uploads across several categories. */
export const Populated: Story = {
  args: {
    videos: [
      video({ id: 'v1', tags: ['game'] }),
      video({ id: 'v2', title: '3D LIVE!', tags: ['3d'], durationMin: 62 }),
      video({ id: 'v3', title: 'Zzz… ASMR', tags: ['asmr'], durationMin: 45 }),
      video({ id: 'v4', title: 'Cover — Song Name', tags: ['cover'], durationMin: 4 }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('recent-video-v1')).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=v1',
    );
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4);
  },
};

/** A single upload — the grid must not stretch one card across the full width oddly. */
export const SingleVideo: Story = {};

/** Empty: no uploads recorded. An encouraging line, never a hollow grid. */
export const Empty: Story = {
  args: { videos: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('recent-videos-empty')).toBeVisible();
    await expect(canvas.queryByTestId('recent-videos')).toBeNull();
  },
};

/**
 * Edge cases — a very long title (clamped to two lines), an unknown tag (falls
 * back to the `Other` category), and a sub-hour duration.
 */
export const EdgeCases: Story = {
  args: {
    videos: [
      video({
        id: 'long',
        title:
          '【重大告知】とてつもなく長いタイトルのお知らせ配信です！！！！！ここから先はカードの外にはみ出してはいけません',
        tags: ['chatting'],
      }),
      video({ id: 'untagged', title: 'Untagged upload', tags: [], durationMin: 9 }),
      video({ id: 'weird', title: 'Unknown category', tags: ['not-a-category'], durationMin: 1 }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('Other')).toHaveLength(2);
  },
};

/** Japanese locale: JA labels and a JA-formatted date. */
export const Japanese: Story = {
  args: {
    videos: [video({ id: 'ja1', title: '【歌枠】今夜も歌います', tags: ['singing_stream'] })],
    labels: ja.talent.recentVideos,
    locale: 'ja' as const,
  },
};
