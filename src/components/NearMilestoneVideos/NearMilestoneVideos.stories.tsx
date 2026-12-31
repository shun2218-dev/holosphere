import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { videoRef } from '@/domain/view/refs';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type NearMilestoneVideo, NearMilestoneVideos } from './NearMilestoneVideos';

const tile = (
  id: string,
  title: string,
  talent: [string, string, string],
  targetMilestone: number,
  etaDaysSoonest: number,
  etaDaysLatest: number,
): NearMilestoneVideo => ({
  video: videoRef(id, title),
  talent: { id: talent[0], name: talent[1], color: talent[2], href: `/ja/talents/${talent[0]}` },
  targetMilestone,
  etaDaysSoonest,
  etaDaysLatest,
});

const SIX: NearMilestoneVideo[] = [
  tile(
    'HTDQTpaPB88',
    '角巻わため 3rd Album『Hop Step Sheep』クロスフェード',
    ['tsunomaki-watame', '角巻わため', '#FFF29E'],
    1_000_000,
    0.6,
    1,
  ),
  tile(
    '7eArl_Aj6uQ',
    '新曲『アイシカケ』！フルは関連動画から‼️#音乃瀬奏 #アイシカケ',
    ['otonose-kanade', '音乃瀬奏', '#FFE7B5'],
    1_000_000,
    1,
    3,
  ),
  tile(
    '9I2joAEu_Ds',
    '放課後に自撮りしたよ🫶 #もんた界隈 #shorts #ホロライブ',
    ['hakui-koyori', '博衣こより', '#FFACD3'],
    3_000_000,
    // The soonest end has passed since the reading: any time now.
    -0.5,
    1.6,
  ),
  tile(
    '2Z6f4XNNOls',
    'Going My Way / AZKi × 星街すいせい (official)',
    ['hoshimachi-suisei', '星街すいせい', '#50E5F9'],
    10_000_000,
    10,
    20,
  ),
  tile(
    'uWcSGNdbcb8',
    '【逆凸】一週間企画4日目！夜中にいきなり『今からオフコラボ』しようと電話したら何人来てくれるのか？ぺこ！',
    ['pekora', '兎田ぺこら', '#88D2FF'],
    2_000_000,
    30,
    60,
  ),
  tile(
    'oCUVQ3S23KA',
    'とある理由で入店拒否されるマリン船長#shorts',
    ['houshou-marine', '宝鐘マリン', '#FD9F8D'],
    150_000_000,
    95,
    140,
  ),
];

const TWELVE: NearMilestoneVideo[] = [
  ...SIX,
  ...SIX.map((row, index) => ({
    ...row,
    video: videoRef(`more-${index}`, `${row.video.title}（ほか）`),
  })),
];

const meta = {
  title: 'Activity/NearMilestoneVideos',
  component: NearMilestoneVideos,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: { rows: TWELVE, labels: ja.activity.milestones, locale: 'ja' },
} satisfies Meta<typeof NearMilestoneVideos>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Six pictures in three columns, then all twelve. Every estimate is a range, 「約」, or
 * 「以内」 when its soonest end has passed.
 */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId(/^near-milestone-tile-/)).toHaveLength(6);
    await expect(canvas.getByTestId('near-milestone-eta-HTDQTpaPB88')).toHaveTextContent(
      '回まで あと約1日',
    );
    await expect(canvas.getByTestId('near-milestone-eta-7eArl_Aj6uQ')).toHaveTextContent(
      'あと1〜3日',
    );
    await expect(canvas.getByTestId('near-milestone-eta-9I2joAEu_Ds')).toHaveTextContent(
      'あと2日以内',
    );
    await expect(canvas.getByTestId('near-milestone-eta-uWcSGNdbcb8')).toHaveTextContent(
      'あと4〜9週間',
    );
    await expect(canvas.getByTestId('near-milestone-eta-oCUVQ3S23KA')).toHaveTextContent(
      'あと3〜5か月',
    );
    // Past 1億, every 5,000万 (#538).
    await expect(canvas.getByTestId('near-milestone-tile-oCUVQ3S23KA')).toHaveTextContent('1.5億');
    await userEvent.click(canvas.getByTestId('near-milestone-videos-show-all'));
    await expect(canvas.getAllByTestId(/^near-milestone-tile-/)).toHaveLength(12);
  },
};

/** On a phone: a sideways scroller, and no sideways scroll of the page. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement.scrollWidth).toBeLessThanOrEqual(
      canvasElement.ownerDocument.documentElement.clientWidth,
    );
  },
};

/** One video only, with a long title. */
export const Single: Story = {
  args: { rows: [SIX[4]] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByTestId('near-milestone-videos-show-all'),
    ).not.toBeInTheDocument();
  },
};

/** Fewer than one full set: every tile at once, and no 「すべて見る」. */
export const Few: Story = {
  args: { rows: SIX.slice(0, 4) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId(/^near-milestone-tile-/)).toHaveLength(4);
    await expect(canvas.queryByTestId('near-milestone-videos-show-all')).not.toBeInTheDocument();
  },
};

/** Nothing heading for 100万 or more (#542). */
export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('near-milestone-videos-empty')).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: { rows: [], labels: en.activity.milestones, locale: 'en' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('near-milestone-videos-empty'),
    ).toHaveTextContent('1M views or more');
  },
};

/** English: "1M views in about 1 day". */
export const English: Story = {
  args: { labels: en.activity.milestones, locale: 'en' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('near-milestone-eta-HTDQTpaPB88'),
    ).toHaveTextContent('views in about 1 day');
  },
};
