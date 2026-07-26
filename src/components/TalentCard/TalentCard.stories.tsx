import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { TalentCard } from './TalentCard';

const meta = {
  title: 'Talents/TalentCard',
  component: TalentCard,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 340 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    talent: {
      id: 'hoshimachi-suisei',
      name: 'Hoshimachi Suisei',
      generation: 'gen0' as const,
      branch: 'JP' as const,
      debutDate: '2018-03-22',
      color: '#5EB0E5',
    },
    href: '/en/talents/hoshimachi-suisei',
    musicHref: '/en/music/talents/hoshimachi-suisei',
    locale: 'en' as const,
  },
} satisfies Meta<typeof TalentCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: the default card — identity + both destinations, and no metric. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-card-link-hoshimachi-suisei')).toHaveAttribute(
      'href',
      '/en/talents/hoshimachi-suisei',
    );
    await expect(canvas.getByTestId('talent-card-music-hoshimachi-suisei')).toHaveAttribute(
      'href',
      '/en/music/talents/hoshimachi-suisei',
    );
  },
};

/**
 * Japanese locale: the localized name, the JA labels, and a JA-formatted debut
 * date. Nothing about the layout changes — the card is identity only.
 */
export const Japanese: Story = {
  args: {
    talent: {
      id: 'shirakami-fubuki',
      name: '白上フブキ',
      generation: 'gamers' as const,
      branch: 'JP' as const,
      debutDate: '2018-06-01',
      color: '#7ED8E8',
    },
    href: '/ja/talents/shirakami-fubuki',
    musicHref: '/ja/music/talents/shirakami-fubuki',
    labels: ja.talents.card,
    locale: 'ja' as const,
  },
};

/**
 * Edge case — a long name and the longest branch/unit labels. The name truncates
 * to one line instead of pushing the two links out of the card.
 */
export const LongName: Story = {
  args: {
    talent: {
      id: 'long-name-talent',
      name: 'Ceres Fauna the Keeper of the Forest and Very Long Name',
      generation: 'flowglow' as const,
      branch: 'DEV_IS' as const,
      debutDate: '2024-05-18',
      color: '#8FD6A9',
    },
    href: '/en/talents/long-name-talent',
    musicHref: '/en/music/talents/long-name-talent',
  },
};

/**
 * Edge case — a malformed debut date. The formatter falls back to the raw string
 * rather than rendering "Invalid Date".
 */
export const UnparseableDebutDate: Story = {
  args: {
    talent: {
      id: 'unknown-debut',
      name: 'Unknown Debut',
      generation: 'id_gen3' as const,
      branch: 'ID' as const,
      debutDate: 'unknown',
      color: '#E8A0BF',
    },
    href: '/en/talents/unknown-debut',
    musicHref: '/en/music/talents/unknown-debut',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Debuted unknown')).toBeInTheDocument();
    await expect(canvas.queryByText(/Invalid Date/)).toBeNull();
  },
};
