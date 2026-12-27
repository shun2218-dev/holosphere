import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { SongSteps } from './SongSteps';

const SUISEI = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei')?.color ?? '';

const meta = {
  title: 'Talent/SongSteps',
  component: SongSteps,
  parameters: { layout: 'fullscreen' },
  args: {
    heading: '歌のあゆみ',
    empty: ja.music.talent.steps.empty,
    steps: [
      {
        videoId: 'sm4KMKurd8E',
        title: 'メルティランドナイトメア（歌ってみた）',
        date: '2018年4月30日',
        label: 'はじめての歌',
        views: null,
        highlight: false,
      },
      {
        videoId: '3cqV5BKJHyk',
        title: 'comet',
        date: '2018年11月22日',
        label: 'はじめてのオリジナル曲',
        views: null,
        highlight: false,
      },
      {
        videoId: 'lGQDHKzLznE',
        title: 'ビビデバ',
        date: '2024年3月22日',
        label: 'いちばん見られている歌',
        views: '1.88億回',
        highlight: true,
      },
      {
        videoId: '2Z6f4XNNOls',
        title: 'ゾンビゾンビゾンビ',
        date: '2026年10月24日',
        label: '最新のオリジナル曲',
        views: '143.7万回',
        highlight: false,
      },
    ],
  },
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme(SUISEI)}>
        <PageContainer gap="md">
          <Story />
        </PageContainer>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof SongSteps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4);
    await expect(canvas.getByTestId('song-step-lGQDHKzLznE')).toHaveTextContent('1.88億回');
  },
};

/** One song that is all of them, with a long title and no picture. */
export const OneSong: Story = {
  args: {
    steps: [
      {
        videoId: 'missing',
        title: 'とても長い曲名'.repeat(8),
        date: '2026年9月24日',
        label: 'はじめての歌・はじめてのオリジナル曲・いちばん見られている歌',
        views: '3,456回',
        highlight: true,
      },
    ],
  },
};

/** Only Shorts or karaoke streams: one line. */
export const Empty: Story = {
  args: { steps: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('歌のあゆみ');
    await expect(canvas.getByText('歌のあゆみに掲載できる歌はまだありません。')).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: { steps: [], heading: en.music.talent.steps.heading, empty: en.music.talent.steps.empty },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('Their songs so far');
    await expect(canvas.getByText('No songs to show here yet.')).toBeVisible();
  },
};
