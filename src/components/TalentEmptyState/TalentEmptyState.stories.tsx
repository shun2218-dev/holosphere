import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentNameColor, talentTheme } from '@/domain/talent/talent-theme';

import { TalentEmptyState, type TalentMate } from './TalentEmptyState';

const mate = (id: string): TalentMate => {
  const talent = TALENTS.find((entry) => entry.id === id);
  const picture = TALENT_PICTURES.find((entry) => entry.talentId === id);
  return {
    id,
    name: talent?.nameJp ?? talent?.name ?? id,
    color: talent?.color ?? '#ffffff',
    href: `/ja/talents/${id}`,
    picture: picture ? { videoId: picture.videoId, crop: picture.crop } : undefined,
  };
};

const meta = {
  title: 'Talent/TalentEmptyState',
  component: TalentEmptyState,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    heading: '動画はまだ集計していません',
    body: 'このサイトは現在、2026年10月25日までの動画を取り込んでいます。宙科そぴあの歌や配信は、次の取り込みから表示されます。',
    matesHeading: 'アソビ★まわり隊！のメンバー',
    mates: [mate('achichi-mela'), mate('hyakuto-kyoko'), mate('suzuna-tsuzuri')],
  },
  decorators: [
    (Story) => (
      // 宙科そぴあ's colours, as on her page.
      <TalentTheme theme={talentTheme('#7B85FF')}>
        <PageContainer gap="md">
          <Story />
        </PageContainer>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What is going on, and the three others in the unit with their pictures. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { name: '動画はまだ集計していません' }),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
    // Each name in its own colour, made readable on this page (`talentNameColor`).
    const mela = talentNameColor('#53B0FF');
    await expect(canvas.getByText('熱千めら').style.color).not.toBe('');
    if (mela) await expect(canvas.getByText('熱千めら')).toHaveStyle({ color: mela });
    await expect(canvas.getByTestId('talent-mate-hyakuto-kyoko')).toHaveAttribute(
      'href',
      '/ja/talents/hyakuto-kyoko',
    );
  },
};

/** On a phone: three across, as in the design. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement).getByTestId('talent-empty');
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** Long English names and a mate without a picture yet. */
export const LongNamesInEnglish: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    heading: 'No videos counted yet',
    body: "This site has imported videos up to October 25, 2026. Sorashina Sopia's songs and streams will appear after the next import.",
    matesHeading: 'Members of ASOBI★MAWARI-TAI!',
    mates: [
      { ...mate('achichi-mela'), name: 'Achichi Mela' },
      { ...mate('hyakuto-kyoko'), name: 'Hyakuto Kyoko', picture: undefined },
      { ...mate('elizabeth-rose-bloodflame'), name: 'Elizabeth Rose Bloodflame' },
    ],
  },
  play: async ({ canvasElement }) => {
    const root = within(canvasElement).getByTestId('talent-empty');
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** Nobody else in the unit: no members heading, no empty grid. */
export const Empty: Story = {
  args: { mates: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading', { name: /のメンバー/ })).toBeNull();
    await expect(canvas.queryByRole('list')).toBeNull();
  },
};
