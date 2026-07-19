import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { MusicTeaserCard } from './MusicTeaserCard';

const meta = {
  title: 'Music/MusicTeaserCard',
  component: MusicTeaserCard,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 320 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    href: '/en/music/talents/hoshimachi-suisei',
    talentName: 'Hoshimachi Suisei',
    talentColor: '#5EB0E5',
    count: 0,
    locale: 'en' as const,
  },
} satisfies Meta<typeof MusicTeaserCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: a count + the most recent song, linking into the talent's music page. */
export const Populated: Story = {
  args: {
    count: 128,
    latest: { title: 'ビビデバ (Cover)', startedAt: '2026-06-10T12:00:00.000Z' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-teaser')).toHaveAttribute(
      'href',
      '/en/music/talents/hoshimachi-suisei',
    );
    await expect(canvas.getByTestId('music-teaser-count')).toHaveTextContent('128');
    await expect(canvas.getByTestId('music-teaser-latest')).toHaveTextContent('ビビデバ (Cover)');
    await expect(canvas.getByText(/See all their music/)).toBeVisible();
  },
};

/**
 * Empty is N/A for this card — the page omits it entirely when the talent hosts no music, so the
 * component always renders with a positive count. The boundary states below (a single song, and a
 * count with no resolvable latest row) stand in for the "empty/edge" governance states.
 */
export const SingleSong: Story = {
  args: {
    count: 1,
    latest: { title: 'Stellar Stellar', startedAt: '2021-11-01T12:00:00.000Z' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-teaser-count')).toHaveTextContent('1');
  },
};

/** Edge: a count with no latest row available — the "Latest" line is simply omitted. */
export const NoLatest: Story = {
  args: { count: 12, latest: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-teaser-count')).toHaveTextContent('12');
    await expect(canvas.queryByTestId('music-teaser-latest')).toBeNull();
  },
};

/** Japanese locale + dictionary labels. */
export const Localized: Story = {
  args: {
    talentName: '星街すいせい',
    count: 128,
    latest: { title: 'ビビデバ (Cover)', startedAt: '2026-06-10T12:00:00.000Z' },
    labels: ja.talent.musicTeaser,
    locale: 'ja' as const,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('ミュージック')).toBeVisible();
    await expect(canvas.getByText('曲を歌唱')).toBeVisible();
    await expect(canvas.getByText(/すべての楽曲を見る/)).toBeVisible();
  },
};
