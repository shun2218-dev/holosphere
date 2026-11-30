import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, waitFor, within } from 'storybook/test';

import { TALENT_PICTURES } from '@/data/talent-pictures';

import { TalentCard } from './TalentCard';

const pictureOf = (talentId: string) =>
  TALENT_PICTURES.find((picture) => picture.talentId === talentId);

const meta = {
  title: 'Talents/TalentCard',
  component: TalentCard,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-ink">
        {/* As wide as one of six on a 1280px screen. */}
        <div style={{ width: 210 }}>
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    talent: {
      id: 'miko',
      name: 'さくらみこ',
      generation: 'gen0' as const,
      color: '#FF8FDF',
    },
    href: '/ja/talents/miko',
    picture: pictureOf('miko'),
  },
} satisfies Meta<typeof TalentCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: one link, named after the talent and their generation. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'さくらみこ Gen 0' })).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
  },
};

/** English, with a dark colour that has to be lightened. */
export const English: Story = {
  args: {
    talent: {
      id: 'sora',
      name: 'Tokino Sora',
      generation: 'gen0' as const,
      color: '#266AFF',
    },
    href: '/en/talents/sora',
    picture: pictureOf('sora'),
  },
};

/** Empty: a talent whose picture hasn't been chosen yet. */
export const NoPicture: Story = {
  args: { picture: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-colour-panel')).toBeEmptyDOMElement();
    await expect(canvasElement.querySelector('img')).toBeNull();
  },
};

/** Every file of the picture failed to load: the same panel as with no picture. */
export const PictureFailed: Story = {
  args: {
    picture: { videoId: '___________', crop: { x: 176, y: 36, width: 378, squareY: 112 } },
    eager: true,
  },
  play: async ({ canvasElement }) => {
    // Doesn't depend on the network: each event stands for one file that failed.
    await waitFor(() => {
      canvasElement.querySelector('img')?.dispatchEvent(new Event('error'));
      expect(within(canvasElement).getByTestId('talent-colour-panel')).toBeVisible();
    });
  },
};

/** The longest parts between 「・」, at the width of a phone's three columns. */
export const LongNameOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  decorators: [
    (Story) => (
      <div style={{ width: 105 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    talent: {
      id: 'elizabeth-rose-bloodflame',
      name: 'エリザベス・ローズ・ブラッドフレイム',
      generation: 'en_justice' as const,
      color: '#C7383B',
    },
    href: '/ja/talents/elizabeth-rose-bloodflame',
    picture: pictureOf('elizabeth-rose-bloodflame'),
  },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link');
    await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
  },
};

/** A colour the theme can't read: the site's colours are used. */
export const MalformedColour: Story = {
  args: {
    talent: { id: 'miko', name: 'Sakura Miko', generation: 'gen0' as const, color: 'oops' },
    picture: undefined,
  },
};
