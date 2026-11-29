import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { VideoCardData } from '@/components/VideoCard/VideoCard';
import ja from '@/i18n/dictionaries/ja.json';

import { MusicGrid } from './MusicGrid';

let seq = 0;
const makeVideo = (overrides: Partial<VideoCardData> = {}): VideoCardData => ({
  id: `vid${(++seq).toString().padStart(4, '0')}`,
  title: `Song #${seq} / covered with love`,
  kind: 'cover',
  talentName: 'Hoshimachi Suisei',
  talentColor: '#5fd0ff',
  startedAt: '2024-06-01T12:00:00.000Z',
  durationMin: 4,
  viewCount: 250_000,
  likeCount: 12_000,
  commentCount: 800,
  songKey: null,
  coverCount: 0,
  ...overrides,
});

const VIDEOS: VideoCardData[] = [
  makeVideo({ id: 'grid0001', songKey: 'フォニイ', coverCount: 4 }),
  makeVideo({ id: 'grid0002', kind: 'original', talentName: 'Gawr Gura', talentColor: '#5f8cff' }),
  makeVideo({ id: 'grid0003', viewCount: null, likeCount: null, commentCount: null }),
  makeVideo({ id: 'grid0004' }),
  makeVideo({ id: 'grid0005' }),
  makeVideo({ id: 'grid0006' }),
];

const meta = {
  title: 'Music/MusicGrid',
  component: MusicGrid,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-white">
        <Story />
      </div>
    ),
  ],
  args: { videos: VIDEOS, locale: 'en' as const },
} satisfies Meta<typeof MusicGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Populated: newest-first cards in URL order, with NO rank numbers or any
 * per-talent ordering cue (no-shaming) — order comes from the recency sort alone.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const grid = canvas.getByTestId('music-grid');
    await expect(grid.querySelectorAll('article').length).toBe(6);
    // No ranking UI: no element renders a "#1"-style position marker.
    await expect(canvas.queryByText(/^#\d+$/)).not.toBeInTheDocument();
    // The hidden-count card renders "—" for withheld likes (never 0).
    await expect(canvas.getByTestId('video-card-views-grid0003')).toHaveTextContent('—');
  },
};

/** Empty: encouraging copy + shortcut chips that widen the view — never a dead end. */
export const Empty: Story = {
  args: {
    videos: [],
    emptyShortcuts: [
      { label: 'Show the whole catalog', href: '/en/music' },
      { label: 'Include Shorts', href: '/en/music?shorts=include' },
      { label: 'Include karaoke lives', href: '/en/music?karaoke=1' },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = canvas.getByTestId('music-grid-empty');
    await expect(empty).toHaveTextContent('No songs match this view — yet.');
    const shortcuts = canvas.getAllByTestId('music-grid-shortcut');
    await expect(shortcuts.length).toBe(3);
    await expect(shortcuts[1]).toHaveAttribute('href', '/en/music?shorts=include');
  },
};

/** Edge case: a single result still lays out (2-col track, one card), no shortcuts needed. */
export const EdgeCaseSingleCard: Story = {
  args: { videos: [makeVideo({ id: 'lone0001' })] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-card-lone0001')).toBeInTheDocument();
    await expect(canvas.queryByTestId('music-grid-empty')).not.toBeInTheDocument();
  },
};

/** Japanese empty state from the dictionary. */
export const Localized: Story = {
  args: {
    videos: [],
    locale: 'ja',
    labels: ja.music.grid,
    emptyShortcuts: [{ label: ja.music.grid.resetAll, href: '/ja/music' }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-grid-empty')).toHaveTextContent(
      'この条件に合う楽曲はまだ見つかりません。',
    );
    await expect(canvas.getByTestId('music-grid-shortcut')).toHaveAttribute('href', '/ja/music');
  },
};
