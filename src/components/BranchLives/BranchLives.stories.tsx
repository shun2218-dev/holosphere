import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { person } from '@/components/BranchPeople/branch-fixtures';
import type { LiveRowItem } from '@/components/LiveTimeline/LiveTimeline';
import { LIST_PAGE } from '@/components/ui/list-page';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { BranchLives } from './BranchLives';

const THIRTEEN = ['azki', 'miko', 'sora', 'roboco', 'hoshimachi-suisei', 'pekora', 'lamy'];

function live(slug: string, over: Partial<LiveRowItem>, ids: readonly string[]): LiveRowItem {
  return {
    slug,
    href: `/ja/lives/${slug}`,
    title: slug,
    isFes: false,
    date: '01.09–10',
    startDate: '2027-01-09',
    venue: 'Kアリーナ横浜',
    people: ids.map((id) => person(id, 'ja')),
    headCount: ids.length,
    ...over,
  };
}

const meta = {
  title: 'Branches/BranchLives',
  component: BranchLives,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={LIST_PAGE}>
        <Story />
      </div>
    ),
  ],
  args: {
    branch: 'JP',
    allHref: '/ja/lives',
    labels: ja.branch.lives,
    rowLabels: ja.lives,
    lives: [
      live('stage', { title: 'hololive RECORDS MUSIC STAGE 2027' }, THIRTEEN),
      live(
        'mgo',
        {
          title: 'Midnight Grand Orchestra 2nd LIVE「Project: Allegro」',
          date: '02.11',
          startDate: '2027-02-11',
          venue: '幕張メッセ',
        },
        ['hoshimachi-suisei'],
      ),
      live(
        'ayafubumi',
        {
          title: 'AyaFubuMi 1st Live「百花繚乱あやふぶみ」',
          date: '02.13–14',
          startDate: '2027-02-13',
          venue: '有明アリーナ',
        },
        ['fubuki', 'nakiri-ayame', 'mio'],
      ),
    ],
  },
} satisfies Meta<typeof BranchLives>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: 'mobile2' } };
const SMALL_PHONE = { viewport: { value: 'mobile1' } };

/** Nothing is wider than the screen. */
async function fits() {
  const { scrollWidth, clientWidth } = document.documentElement;
  await expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

/** Four faces at most, then how many more from this branch. The year is said once. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = within(canvas.getByTestId('live-stage'));
    await expect(first.getAllByTestId('talent-avatar')).toHaveLength(4);
    await expect(first.getByText('ほか3人')).toBeVisible();
    await expect(first.getByText(/^JP の出演者：AZKi、/)).toBeInTheDocument();
    await expect(canvas.getAllByText('2027')).toHaveLength(1);
    await expect(canvas.getByRole('link', { name: 'ライブの一覧を見る' })).toHaveAttribute(
      'href',
      '/ja/lives',
    );
    await fits();
  },
};

export const PopulatedPhone: Story = { ...Populated, globals: PHONE };

export const EnglishOnAPhone: Story = {
  globals: SMALL_PHONE,
  args: { labels: en.branch.lives, rowLabels: en.lives },
  play: async () => fits(),
};

/** Empty: no heading, and nothing said about it. */
export const Empty: Story = {
  args: { lives: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading')).toBeNull();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

/** The first one is today (#660). */
export const Today: Story = {
  args: { lives: meta.args.lives.map((one, i) => (i === 0 ? { ...one, mark: '本日開催' } : one)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByTestId('live-stage')).getByText('本日開催')).toBeVisible();
    await expect(canvas.getAllByTestId('today-mark')).toHaveLength(1);
  },
};
