import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { videoRef } from '@/domain/view/refs';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type ComebackVideoRow, type RisingVideoRow, RisingVideos } from './RisingVideos';

const talent = (id: string, name: string, color: string) => ({
  id,
  name,
  color,
  href: `/ja/talents/${id}`,
});

const WATAME = talent('tsunomaki-watame', '角巻わため', '#FFF29E');
const KOYORI = talent('hakui-koyori', '博衣こより', '#FFACD3');
const MIKO = talent('sakura-miko', 'さくらみこ', '#FF9CB4');
const CALLIOPE = talent('mori-calliope', '森カリオペ', '#FE9CA2');
const RIRIKA = talent('ichijou-ririka', '一条莉々華', '#FE98BC');

const FIVE: RisingVideoRow[] = [
  {
    video: videoRef(
      'yhJ1yAqATmQ',
      '【Animation MV】リスポーン!!／角巻わため【original】(アニメ「#凶乱令嬢」オープニングテーマ)',
    ),
    talent: WATAME,
    viewsPerDay: 23_456,
  },
  {
    video: videoRef(
      'YFnkzhUyz18',
      'YOASOBI「怪物」/スターアニマル (ときのそら・星街すいせい・大空スバル・尾丸ポルカ・博衣こより・沙花叉クロヱ) cover',
    ),
    talent: KOYORI,
    viewsPerDay: 5_696,
  },
  {
    video: videoRef('-Jth3Vp85tA', 'ray / covered by ホロライブ0期生'),
    talent: MIKO,
    viewsPerDay: 11_234,
  },
  {
    video: videoRef(
      '7xYekUcLRs4',
      'Libera Me From Hell - Mori Calliope x Elizabeth Rose Bloodflame // GURREN LAGANN (Cover)',
    ),
    talent: CALLIOPE,
    viewsPerDay: 25_010,
  },
  {
    video: videoRef(
      'uvc7QQqJBBI',
      '清楚お姉さんAZKiとお料理しま…アレ？ #shorts #一条莉々華の限界飯',
    ),
    talent: RIRIKA,
    viewsPerDay: 39_120,
  },
];

/** Twenty rows: the five above and fifteen more. */
const TWENTY: RisingVideoRow[] = [
  ...FIVE,
  ...Array.from({ length: 15 }, (_, index) => ({
    video: videoRef(`more-${index}`, `ほかの伸びている動画 ${index + 6}`),
    talent: [WATAME, KOYORI, MIKO][index % 3],
    viewsPerDay: 2_000 + index * 100,
  })),
];

const COMEBACKS: ComebackVideoRow[] = [
  { ...FIVE[2], surgeRatio: 24.3, ageDays: 1_400 },
  { ...FIVE[0], surgeRatio: 6.8, ageDays: 400 },
  { ...FIVE[3], surgeRatio: 3.1, ageDays: 75 },
];

const meta = {
  title: 'Activity/RisingVideos',
  component: RisingVideos,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: { recent: TWENTY, comebacks: COMEBACKS, labels: ja.activity.rising, locale: 'ja' },
} satisfies Meta<typeof RisingVideos>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first five recent videos, then up to twenty. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId(/^rising-row-/)).toHaveLength(5);
    await expect(canvas.getByTestId('rising-row-yhJ1yAqATmQ')).toHaveTextContent('2.3万回');
    await userEvent.click(canvas.getByTestId('rising-show-more'));
    await expect(canvas.getAllByTestId(/^rising-row-/)).toHaveLength(20);
  },
};

/** On a phone: the rank and the count move into the text column. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
};

/** The other tab: how many times its usual pace, and how old the video is. */
export const Comebacks: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('rising-tab-comeback'));
    await expect(canvas.getByTestId('rising-tab-comeback')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(canvas.getByTestId('rising-surge--Jth3Vp85tA')).toHaveTextContent('いつもの24倍');
    // Three rows: no button.
    await expect(canvas.queryByTestId('rising-show-more')).not.toBeInTheDocument();
  },
};

/** Exactly five: no button. A single row is the same. */
export const ExactlyFive: Story = {
  args: { recent: FIVE },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('rising-show-more')).not.toBeInTheDocument();
  },
};

/** Nothing yet in either tab. */
export const Empty: Story = {
  args: { recent: [], comebacks: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('rising-empty')).toHaveTextContent(
      ja.activity.rising.emptyRecent,
    );
    await userEvent.click(canvas.getByTestId('rising-tab-comeback'));
    await expect(canvas.getByTestId('rising-empty')).toHaveTextContent(
      ja.activity.rising.emptyComeback,
    );
  },
};

/** English. */
export const English: Story = {
  args: { labels: en.activity.rising, locale: 'en' },
};
