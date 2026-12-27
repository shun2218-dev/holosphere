import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentKaraoke } from './TalentKaraoke';

/** 熱千めら's two karaoke streams, as on 4 December 2026. */
const MELA = [
  {
    id: 'mela-karaoke-1',
    title: '楽曲オタクのボカロ＆アニソン歌枠なのじゃ！【ホロライブ/熱千めら】',
    startedAt: '2026-11-30T11:00:00Z',
    durationMin: 121,
    viewCount: 338_000,
  },
  {
    id: 'mela-karaoke-2',
    title: '楽曲オタクの歌枠なのじゃ！【ホロライブ/熱千めら】',
    startedAt: '2026-11-08T11:00:00Z',
    durationMin: 95,
    viewCount: 340_000,
  },
];

const KARAOKE_TAB = '/ja/talents/achichi-mela/music?tab=karaoke';

const meta = {
  title: 'Talent/TalentKaraoke',
  component: TalentKaraoke,
  args: {
    videos: MELA,
    headingId: 'karaoke-heading',
    locale: 'ja',
    labels: ja.talent.karaoke,
    viewsLabel: ja.talent.views.count,
    newTab: ja.talent.frame.newTab,
    all: { label: '歌枠をすべて見る（2本）', href: KARAOKE_TAB },
  },
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme('#53B0FF')}>
        <PageContainer gap="md">
          {/* The main column's width beside the PC summary. */}
          <div className="max-w-[760px]">
            <Story />
          </div>
        </PageContainer>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentKaraoke>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No song yet: says so, the two karaoke streams, and what will replace them. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('歌');
    await expect(
      canvas.getByText('歌ってみた・オリジナル曲はまだありません。現在は歌枠で歌っています。'),
    ).toBeVisible();
    await expect(canvas.getByTestId('talent-karaoke-mela-karaoke-1')).toHaveTextContent(
      '歌枠・11月30日・2時間1分・33.8万回',
    );
    await expect(canvas.getByTestId('talent-karaoke-mela-karaoke-1')).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=mela-karaoke-1',
    );
    // A new tab, said like the hero's YouTube link.
    await expect(canvas.getByTestId('talent-karaoke-mela-karaoke-1')).toHaveAccessibleName(
      /（新しいタブで開きます）$/,
    );
  },
};

/** On a phone, one stream per row. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement).getByTestId('talent-karaoke');
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** No song and no karaoke stream: one line, which leaves room for Shorts. */
export const Empty: Story = {
  args: { videos: [], all: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('歌');
    await expect(
      canvas.getByText('歌ってみた・オリジナル曲・歌枠の動画は、Shorts を除いてまだありません。'),
    ).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: { videos: [], all: null, locale: 'en', labels: en.talent.karaoke },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('Songs');
    await expect(
      canvas.getByText('No covers, original songs or karaoke streams yet, apart from any Shorts.'),
    ).toBeVisible();
  },
};

/** One stream, its count not read yet (left out, never 0), with a very long title. */
export const OneWithUnknownViewsAndLongTitle: Story = {
  args: {
    videos: [
      {
        ...MELA[0],
        id: 'long',
        title: '【歌枠】とても長いタイトルの歌枠'.repeat(8),
        viewCount: null,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByTestId('talent-karaoke-long');
    await expect(card).toHaveTextContent(/歌枠・11月30日・2時間1分（新しいタブで開きます）$/);
    await expect(card).not.toHaveTextContent('回');
  },
};

/** More streams than the section shows (it shows 4): the link to all of them says how many. */
export const MoreThanShown: Story = {
  args: {
    videos: [...MELA, ...MELA.map((video) => ({ ...video, id: `${video.id}-b` }))],
    all: { label: '歌枠をすべて見る（7本）', href: KARAOKE_TAB },
  },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByTestId('talent-karaoke-all');
    await expect(link).toHaveTextContent('歌枠をすべて見る（7本）');
    await expect(link).toHaveAttribute('href', KARAOKE_TAB);
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

export const English: Story = {
  args: {
    locale: 'en',
    labels: en.talent.karaoke,
    viewsLabel: en.talent.views.count,
    newTab: en.talent.frame.newTab,
    all: {
      label: 'See all karaoke streams (2)',
      href: '/en/talents/achichi-mela/music?tab=karaoke',
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('talent-karaoke-mela-karaoke-1'),
    ).toHaveTextContent('Karaoke · Nov 30 · 2h 1m · 338K views');
  },
};
