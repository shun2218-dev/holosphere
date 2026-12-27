import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TALENTS } from '@/data/hololive';
import type { SongGains } from '@/domain/song/song-growth';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentNearMilestones } from './TalentNearMilestones';

const SUISEI = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei')?.color ?? '';

/** Gains by id, each over a whole 7 days. */
const weekly = (views: Record<string, number>): SongGains =>
  Object.fromEntries(Object.entries(views).map(([id, gained]) => [id, { views: gained, days: 7 }]));

const video = (id: string, title: string, viewCount: number | null) => ({
  id,
  title,
  startedAt: '2025-05-19T12:00:00.000Z',
  viewCount,
});

const labels = (dict: typeof ja) => ({
  growth: dict.talent.songGrowth,
  count: dict.talent.views.count,
});

const meta = {
  title: 'Talent/TalentNearMilestones',
  component: TalentNearMilestones,
  parameters: { layout: 'fullscreen' },
  args: {
    videos: [
      video('VPhLXeU25KA', '綺麗事', 9_925_000),
      video('di9NZ6ja_mE', 'Chatter Chatter / 星街すいせい × 宝鐘マリン', 4_920_000),
      video('DeAD2b1x3tQ', '月に向かって撃て', 4_915_000),
    ],
    // 7万, 3.1万 and 2.2万 a week.
    gains: weekly({ VPhLXeU25KA: 70_000, di9NZ6ja_mE: 31_000, DeAD2b1x3tQ: 22_000 }),
    locale: 'ja',
    labels: labels(ja),
  },
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme(SUISEI)}>
        <div className="max-w-[760px] p-4 md:p-10">
          <Story />
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentNearMilestones>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three of their songs close to a round number, with about how many days at this pace. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = canvas.getByTestId('near-milestone-VPhLXeU25KA');
    await expect(first).toHaveTextContent('1,000万まで あと7.5万');
    await expect(first).toHaveTextContent('いまの伸びなら約8日');
    await expect(first).toHaveAttribute('href', 'https://www.youtube.com/watch?v=VPhLXeU25KA');
  },
};

/** The longest counts, just short of a milestone, never read as if they were there (#546). */
export const JustShort: Story = {
  args: {
    videos: [
      video('VPhLXeU25KA', 'もうすぐ2億回の歌', 199_990_000),
      video('di9NZ6ja_mE', 'もうすぐ1億回の歌 / 星街すいせい × 宝鐘マリン', 98_765_432),
    ],
    gains: weekly({ VPhLXeU25KA: 70_000, di9NZ6ja_mE: 310_000 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = canvas.getByTestId('near-milestone-VPhLXeU25KA');
    await expect(first).toHaveTextContent('1.99億回');
    await expect(first).toHaveTextContent('2億まで あと1万');
    // 1,234,568 left, rounded up.
    await expect(canvas.getByTestId('near-milestone-di9NZ6ja_mE')).toHaveTextContent(
      '1億まで あと124万',
    );
  },
};

/** The rollup is empty right after the release: the round numbers, no estimates. */
export const NoGainsYet: Story = {
  args: { gains: {} },
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByTestId('talent-near-milestones');
    await expect(list).toHaveTextContent('500万まで あと8万');
    await expect(list).not.toHaveTextContent('いまの伸びなら');
  },
};

/**
 * One song, gaining too slowly for an estimate (over a year), and a long title. A
 * hidden count never makes a row.
 */
export const EdgeCases: Story = {
  args: {
    videos: [video('slow', 'とても長い曲名'.repeat(8), 4_960_000), video('hidden', '非公開', null)],
    gains: weekly({ slow: 100 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1);
    await expect(canvas.getByTestId('near-milestone-slow')).not.toHaveTextContent('いまの伸びなら');
  },
};

export const English: Story = {
  args: { locale: 'en', labels: labels(en) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('near-milestone-VPhLXeU25KA')).toHaveTextContent(
      '10M · 75K to go',
    );
  },
};

/** No song is close: one line. */
export const Empty: Story = {
  args: { videos: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('もうすぐ大台');
    await expect(canvas.getByText('現在、大台に届きそうな歌はありません。')).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: { videos: [], locale: 'en', labels: labels(en) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Close to a milestone',
    );
    await expect(canvas.getByText('No songs are close to a milestone right now.')).toBeVisible();
  },
};

/** No other song is close, but one of the cards above is: 「ほかに」, so the two agree. */
export const EmptyWithACardNear: Story = {
  args: { videos: [], otherNear: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('現在、ほかに大台に届きそうな歌はありません。'),
    ).toBeVisible();
  },
};

export const EmptyWithACardNearEnglish: Story = {
  args: { videos: [], otherNear: true, locale: 'en', labels: labels(en) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('No other songs are close to a milestone right now.'),
    ).toBeVisible();
  },
};
