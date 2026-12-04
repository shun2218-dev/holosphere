import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentTheme } from '@/domain/talent/talent-theme';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentMusicHeader } from './TalentMusicHeader';

const colorOf = (id: string) => TALENTS.find((talent) => talent.id === id)?.color ?? '';

const meta = {
  title: 'Talent/TalentMusicHeader',
  component: TalentMusicHeader,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    title: '星街すいせいの歌',
    back: { label: '星街すいせい', href: '/ja/talents/hoshimachi-suisei' },
    count: { value: '92', unit: '本' },
    kinds: 'オリジナル曲 46・歌ってみた 46',
    note: ja.music.talent.note,
    art: ['2Z6f4XNNOls', 'kPqmld3_lSs', 'M1GYqy0tHV0', 'di9NZ6ja_mE'],
  },
  decorators: [
    (Story, { parameters }) => (
      <TalentTheme theme={talentTheme(colorOf(parameters.talentId ?? 'hoshimachi-suisei'))}>
        <div className="min-h-screen">
          <PageContainer gap="md">
            <Story />
          </PageContainer>
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentMusicHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Four of their newest songs beside the one count. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('星街すいせいの歌');
    await expect(canvas.getByTestId('talent-music-count')).toHaveTextContent('92');
    await expect(canvas.getByTestId('talent-music-back')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei',
    );
    await expect(canvas.getByTestId('talent-music-art').children).toHaveLength(4);
  },
};

/** One song: one picture, and a long name. */
export const OneSongLongName: Story = {
  args: {
    title: 'ラオーラ・パンテーラ・ジ・アンブレイカブル・ウルトラロングネームの歌',
    count: { value: '1', unit: '本' },
    kinds: 'オリジナル曲 1・歌ってみた 0',
    art: ['UpEPkPg8YP4'],
  },
};

/** No songs yet: their `/talents` picture, and no count at all (never 「0本」). */
export const Empty: Story = {
  parameters: { talentId: 'sorashina-sopia' },
  args: {
    title: '宙科そぴあの歌',
    back: { label: '宙科そぴあ', href: '/ja/talents/sorashina-sopia' },
    count: null,
    kinds: null,
    note: null,
    art: [],
    portrait: TALENT_PICTURES.find((p) => p.talentId === 'sorashina-sopia') ?? null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-music-counts')).toBeNull();
    await expect(canvas.getByTestId('talent-music-portrait')).toBeVisible();
  },
};
