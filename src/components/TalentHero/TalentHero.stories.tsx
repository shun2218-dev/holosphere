import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { PageContainer } from '@/components/ui/PageContainer';

import { TalentHero } from './TalentHero';

const meta = {
  title: 'Talent/TalentHero',
  component: TalentHero,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    name: 'さくらみこ',
    branch: { label: 'JP', href: '/ja/branches/jp' },
    generation: 'Gen 0',
    separator: '、',
    debut: '2018年8月1日デビュー',
    back: { label: 'タレント一覧に戻る', href: '/ja/talents' },
    songs: { label: '歌った曲を見る', href: '/ja/talents/miko/music' },
    art: [
      { videoId: 'XZvQ8YB01UM', vertical: true },
      { videoId: 'wye1FZ0Dp0s', vertical: true },
    ],
  },
  decorators: [
    (Story) => (
      <div className="min-h-screen bg-page text-ink">
        <PageContainer gap="md">
          <Story />
        </PageContainer>
      </div>
    ),
  ],
} satisfies Meta<typeof TalentHero>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two vertical pictures fill the picture area, with nothing cut off. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('さくらみこ');
    await expect(canvas.getByTestId('talent-songs-link')).toHaveAttribute(
      'href',
      '/ja/talents/miko/music',
    );
    await expect(canvas.getByTestId('talent-hero-art').children).toHaveLength(2);
  },
};

/** One landscape picture keeps its own shape. */
export const OneLandscape: Story = {
  args: { art: [{ videoId: '8ZP5eqm4JqM', vertical: false }] },
};

/** One vertical picture takes half of the picture area. */
export const OneVertical: Story = {
  args: { art: [{ videoId: 'XZvQ8YB01UM', vertical: true }] },
};

/** A long name steps down in size, and breaks after 「・」. */
export const LongName: Story = {
  args: { name: 'ネリッサ・レイヴンクロフト' },
  decorators: [
    (Story) => (
      <div className="max-w-[390px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
    const title = within(canvasElement).getByRole('heading', { level: 1 });
    await expect(title).toHaveTextContent('ネリッサ・レイヴンクロフト');
    await expect(title.querySelectorAll('wbr')).toHaveLength(1);
  },
};

/** No songs and no pictures: only the name and facts, with no empty frame. */
export const Empty: Story = {
  args: { songs: null, art: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-songs-link')).toBeNull();
    await expect(canvas.queryByTestId('talent-hero-art')).toBeNull();
  },
};
