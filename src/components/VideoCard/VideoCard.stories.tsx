import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { VideoCard, type VideoCardData } from './VideoCard';

const COVER: VideoCardData = {
  id: 'cover001',
  title: 'フォニイ / covered by 星街すいせい',
  kind: 'cover',
  talentName: 'Hoshimachi Suisei',
  talentColor: '#50E5F9',
  startedAt: '2024-03-15T12:00:00.000Z',
  durationMin: 4,
  viewCount: 1_234_567,
  songKey: 'フォニイ',
  coverCount: 5,
};

const meta = {
  title: 'Music/VideoCard',
  component: VideoCard,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="md:max-w-xs md:p-8">
        <Story />
      </div>
    ),
  ],
  args: { video: COVER, locale: 'en' as const },
} satisfies Meta<typeof VideoCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated cover: the kind as text, a single title link, song-hub link with count. */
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
 * A hidden view count renders "—", never 0 (the hard gate). Without a song tag
 * there is no song link.
 */
export const HiddenViews: Story = {
  args: {
    video: {
      ...COVER,
      id: 'hidden01',
      viewCount: null,
      songKey: null,
      coverCount: 0,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const views = canvas.getByTestId('video-card-views-hidden01');
    await expect(views).toHaveTextContent('—');
    await expect(views).not.toHaveTextContent('0');
    // No song tag → no hub link (songKey null must never link to /songs/).
    await expect(canvas.queryByTestId('video-card-hub-hidden01')).not.toBeInTheDocument();
  },
};

/** A real zero stays "0", so it can't be confused with a hidden count. */
export const ZeroViews: Story = {
  args: { video: { ...COVER, id: 'zero0001', viewCount: 0 } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('video-card-views-zero0001')).toHaveTextContent(
      '0',
    );
  },
};

/**
 * Edge cases: an original, a lone cover (coverCount 1 →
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
    // The site's length format (#378): hours and minutes, `formatDuration`.
    await expect(canvas.getByText('1h 15m')).toBeInTheDocument();
    // A single video sharing the key has no "other covers" to see.
    await expect(canvas.queryByTestId('video-card-hub-edge0001')).not.toBeInTheDocument();
  },
};

/**
 * Posted at 00:30 on New Year's Day in Japan, still New Year's Eve in UTC: the card
 * shows the day and year in Japan, like every other date on the site (#309).
 */
export const PostedJustAfterMidnightInJapan: Story = {
  args: { video: { ...COVER, id: 'newyear1', startedAt: '2024-12-31T15:30:00.000Z' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Jan 1, 2025')).toBeInTheDocument();
    await expect(canvas.queryByText(/2024/)).toBeNull();
  },
};

/**
 * Dance cover (踊ってみた, #187): the `dance` display kind reads its own label, never collapsing into 歌ってみた. Shown in both locales.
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
    // Japanese length and count (#378): 「4分」, 「123万」, no decimal from 100万.
    await expect(canvas.getByText('4分')).toBeInTheDocument();
    await expect(canvas.getByTestId('video-card-views-jacard01')).toHaveTextContent('123万');
    await expect(canvas.getByTestId('video-card-hub-jacard01')).toHaveTextContent(
      'この曲の動画を見る（5本）',
    );
    await expect(canvas.getByTestId('video-card-hub-jacard01')).toHaveAttribute(
      'href',
      '/ja/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4',
    );
  },
};

/**
 * Under 1万 views, the whole number with a separator, never a decimal (#378); a
 * long stream's length in Japanese, 「1時間15分」.
 */
export const UnderTenThousandViewsLocalized: Story = {
  args: {
    locale: 'ja',
    labels: ja.music.card,
    video: { ...COVER, id: 'jasmall1', viewCount: 9_999, durationMin: 75 },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-card-views-jasmall1')).toHaveTextContent('9,999');
    await expect(canvas.getByText('1時間15分')).toBeInTheDocument();
  },
};

/**
 * English under 10,000 views (#378): 「1,234」, not 「1.2K」 — the widest count the
 * stat row can now get. It stays on the card at 320px.
 */
export const UnderTenThousandViewsOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { video: { ...COVER, id: 'ensmall1', viewCount: 1_234, durationMin: 75 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-card-views-ensmall1')).toHaveTextContent('1,234');
    const card = canvas.getByTestId('video-card-ensmall1');
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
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

const SHARED: VideoCardData = {
  ...COVER,
  id: 'Yr1EI_jYBB8',
  title: '【MV】怪物／KAIBUTSU  (Cover)【FUWAMOCO】',
  talentName: 'フワワ・アビスガード',
  talentId: 'fuwawa-abyssgard',
  talentColor: '#67B2FF',
  coOwner: { id: 'mococo-abyssgard', name: 'モココ・アビスガード' },
  songKey: '怪物',
  coverCount: 12,
};

/** A video of both talents who share a channel (#532): two names, each to their own page. */
export const SharedChannel: Story = {
  args: { video: SHARED, locale: 'ja', labels: ja.music.card },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'フワワ・アビスガード' })).toHaveAttribute(
      'href',
      '/ja/talents/fuwawa-abyssgard/music',
    );
    await expect(canvas.getByRole('link', { name: 'モココ・アビスガード' })).toHaveAttribute(
      'href',
      '/ja/talents/mococo-abyssgard/music',
    );
    const card = canvas.getByTestId('video-card-Yr1EI_jYBB8');
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  },
};

/** The same on a phone, in English. */
export const SharedChannelPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    video: {
      ...SHARED,
      talentName: 'Fuwawa Abyssgard',
      coOwner: { id: 'mococo-abyssgard', name: 'Mococo Abyssgard' },
    },
  },
};
