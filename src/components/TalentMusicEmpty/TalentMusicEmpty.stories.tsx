import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { talentTheme } from '@/domain/talent/talent-theme';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentMusicEmpty } from './TalentMusicEmpty';

const SOPIA = TALENTS.find((talent) => talent.id === 'sorashina-sopia')?.color ?? '';
const e = ja.music.talent.empty;

const meta = {
  title: 'Talent/TalentMusicEmpty',
  component: TalentMusicEmpty,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    heading: e.heading,
    body: '2026年9月24日にデビュー。最初の歌の動画が出ると、ここに並びます。動画は12月4日まで取り込み済みです。',
    recent: { label: '宙科そぴあの最近の動画を見る', href: '/ja/talents/sorashina-sopia#recent' },
    newSongs: {
      heading: e.newSongs,
      sub: e.newSongsSub,
      songs: [
        {
          id: 'pTwFsTxsf4w',
          title: '夢幻',
          kind: '歌ってみた',
          original: false,
          people: '虎金妃笑虎・鷹嶺ルイ・12月2日',
        },
        {
          id: 'TbhDIlbj64Q',
          title: '新世界',
          kind: '歌ってみた',
          original: false,
          people: 'ラプラス・ダークネス・鷹嶺ルイ・博衣こよりほか2人・12月1日',
        },
        {
          id: 'Jz2SeJDfml8',
          title: 'PLAY DICE!',
          kind: 'オリジナル曲',
          original: true,
          people: 'ハコス・ベールズ・11月30日',
        },
      ],
    },
  },
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme(SOPIA)}>
        <PageContainer gap="md">
          <Story />
        </PageContainer>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentMusicEmpty>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No songs of their own, and the newest songs from everyone else. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2, name: e.heading })).toBeVisible();
    await expect(canvas.getByTestId('talent-music-recent-link')).toHaveAttribute(
      'href',
      '/ja/talents/sorashina-sopia#recent',
    );
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
  },
};

/**
 * Nothing anywhere yet: the new songs are left out too, and with no recent videos
 * the link goes to their page, not to a #recent section it doesn't have.
 */
export const NothingAnywhere: Story = {
  args: {
    body: '2026年9月24日にデビュー。最初の歌の動画が出ると、ここに並びます。',
    recent: { label: '宙科そぴあのページを見る', href: '/ja/talents/sorashina-sopia' },
    newSongs: { heading: e.newSongs, sub: e.newSongsSub, songs: [] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-music-new-songs')).toBeNull();
    await expect(canvas.getByTestId('talent-music-recent-link')).toHaveAttribute(
      'href',
      '/ja/talents/sorashina-sopia',
    );
  },
};
