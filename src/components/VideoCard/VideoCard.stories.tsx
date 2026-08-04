import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { VideoCard, type VideoCardData } from './VideoCard';

const COVER: VideoCardData = {
  id: 'cover001',
  title: 'フォニイ / covered by 星街すいせい',
  kind: 'cover',
  talentName: 'Hoshimachi Suisei',
  talentColor: '#5fd0ff',
  startedAt: '2024-03-15T12:00:00.000Z',
  durationMin: 4,
  viewCount: 1_234_567,
  likeCount: 45_000,
  commentCount: 2_300,
  songKey: 'フォニイ',
  coverCount: 5,
};

const meta = {
  title: 'Music/VideoCard',
  component: VideoCard,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 320 }}>
        <Story />
      </div>
    ),
  ],
  args: { video: COVER, locale: 'en' as const },
} satisfies Meta<typeof VideoCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated cover: sky type badge with text, single title link, song-hub link with count. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByTestId('video-card-link-cover001');
    await expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=cover001');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // The type badge carries TEXT, never color alone.
    await expect(canvas.getByTestId('video-card-kind-cover001')).toHaveTextContent('Cover');
    // The hub link exists (5 covers share the song) and targets the encoded song key.
    const hub = canvas.getByTestId('video-card-hub-cover001');
    await expect(hub).toHaveTextContent('See other covers (5)');
    await expect(hub).toHaveAttribute(
      'href',
      '/en/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4',
    );
    // The thumbnail is decorative — the link's accessible name is the title alone.
    await expect(canvasElement.querySelector('img')).toHaveAttribute('alt', '');
  },
};

/**
 * Empty/hidden stats: like & comment counts withheld by the uploader render "—"
 * — visually distinct from 0 (the hard gate) — and a 0 renders as "0", proving
 * the two can never be confused.
 */
export const HiddenAndZeroStats: Story = {
  args: {
    video: {
      ...COVER,
      id: 'hidden01',
      viewCount: 0,
      likeCount: null,
      commentCount: null,
      songKey: null,
      coverCount: 0,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-card-views-hidden01')).toHaveTextContent('0');
    await expect(canvas.getByTestId('video-card-likes-hidden01')).toHaveTextContent('—');
    await expect(canvas.getByTestId('video-card-likes-hidden01')).not.toHaveTextContent('0');
    await expect(canvas.getByTestId('video-card-comments-hidden01')).toHaveTextContent('—');
    // No song tag → no hub link (songKey null must never link to /songs/).
    await expect(canvas.queryByTestId('video-card-hub-hidden01')).not.toBeInTheDocument();
  },
};

/**
 * Edge cases: an original (amber badge + text), a lone cover (coverCount 1 →
 * no hub link — nothing to cross-navigate to), and a marathon-length premiere
 * with a long clamped title.
 */
export const EdgeCases: Story = {
  args: {
    video: {
      ...COVER,
      id: 'edge0001',
      title:
        'Stellar Stellar (3D LIVE ver.) — an extremely long title that keeps going to prove the two-line clamp holds the card height steady no matter what',
      kind: 'original',
      durationMin: 75,
      songKey: 'stellar-stellar',
      coverCount: 1,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-card-kind-edge0001')).toHaveTextContent('Original song');
    // A single video sharing the key has no "other covers" to see.
    await expect(canvas.queryByTestId('video-card-hub-edge0001')).not.toBeInTheDocument();
  },
};

/**
 * Dance cover (踊ってみた, #187): the `dance` display kind reads its own badge (rose tint +
 * distinct label), never collapsing into 歌ってみた. Shown in both locales.
 */
export const Dance: Story = {
  args: {
    video: {
      ...COVER,
      id: 'dance001',
      title: '【踊ってみた】モニタリング / DECO*27',
      kind: 'dance',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-card-kind-dance001')).toHaveTextContent('Dance cover');
  },
};

/** Dance cover, Japanese labels: the badge reads 踊ってみた, not 歌ってみた. */
export const DanceLocalized: Story = {
  args: {
    locale: 'ja',
    labels: ja.music.card,
    video: {
      ...COVER,
      id: 'jadance1',
      title: '【踊ってみた】モニタリング / DECO*27',
      kind: 'dance',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-card-kind-jadance1')).toHaveTextContent('踊ってみた');
  },
};

/** Japanese locale: dictionary labels + Intl date/number formatting for ja. */
export const Localized: Story = {
  args: { locale: 'ja', labels: ja.music.card, video: { ...COVER, id: 'jacard01' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-card-kind-jacard01')).toHaveTextContent('歌ってみた');
    await expect(canvas.getByTestId('video-card-hub-jacard01')).toHaveTextContent(
      '他のカバーを見る (5)',
    );
    await expect(canvas.getByTestId('video-card-hub-jacard01')).toHaveAttribute(
      'href',
      '/ja/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4',
    );
  },
};

/**
 * Talent-name link (#157): with `talentId` the host name navigates to the
 * talent's music page; without it (pre-#157 callers, or the talent page's own
 * hosted cards, where a self-link is noise) the name stays plain text.
 */
export const TalentLink: Story = {
  args: {
    video: {
      ...COVER,
      talentId: 'hoshimachi-suisei',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId(`video-card-talent-${COVER.id}`)).toHaveAttribute(
      'href',
      '/en/talents/hoshimachi-suisei/music',
    );
  },
};
