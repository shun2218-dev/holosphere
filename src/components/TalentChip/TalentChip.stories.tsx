import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { talentRef, UNKNOWN_TALENT_COLOR } from '@/domain/view/refs';

import { TalentChip } from './TalentChip';

const meta = {
  title: 'UI/TalentChip',
  component: TalentChip,
  decorators: [
    (Story) => (
      <div className="max-w-xs bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentChip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The ordinary case: a roster talent with a brand color, linking to their page. */
export const Populated: Story = {
  args: {
    talent: talentRef('pekora', { name: '兎田ぺこら', color: '#65c3e8' }, '/ja/talents/pekora'),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: '兎田ぺこら' })).toHaveAttribute(
      'href',
      '/ja/talents/pekora',
    );
  },
};

/**
 * No href: plain text, not a dead link. Correct on a talent's own page — linking
 * to the page you are already on is noise.
 */
export const NotLinked: Story = {
  args: { talent: talentRef('pekora', { name: '兎田ぺこら', color: '#65c3e8' }) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('link')).not.toBeInTheDocument();
  },
};

/** The prose size, used where the talent is the content rather than a caption. */
export const ProseSize: Story = {
  args: {
    talent: talentRef('marine', { name: '宝鐘マリン', color: '#e0304f' }, '/ja/talents/marine'),
    size: 'sm',
  },
};

/**
 * The empty/unknown case: a host id with no roster row. The chip degrades to the
 * id and the neutral fallback color rather than rendering a nameless dot — the
 * music surfaces show every video, including one by a host we have not ingested.
 */
export const UnknownTalent: Story = {
  args: { talent: talentRef('some-unlisted-host') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('some-unlisted-host')).toBeInTheDocument();
  },
};

/** With trailing content on the same line — `Comeback` hangs its "first aired" note here. */
export const WithTrailingNote: Story = {
  args: {
    talent: talentRef('marine', { name: '宝鐘マリン', color: '#e0304f' }),
    children: (
      <>
        <span aria-hidden="true" className="text-white/30">
          ·
        </span>
        <span className="shrink-0 text-white/40">first aired 2 years ago</span>
      </>
    ),
  },
};

/**
 * Boundary: a name far wider than its container. The name truncates and the dot
 * holds its size, so the chip never pushes the row's metrics off-screen.
 */
export const LongName: Story = {
  args: {
    talent: {
      id: 'long',
      name: 'A Talent Whose Display Name Simply Refuses To End No Matter How Narrow The Column Gets',
      color: UNKNOWN_TALENT_COLOR,
    },
  },
};
