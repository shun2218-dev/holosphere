import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { FacetChip } from './FacetChip';

const meta = {
  title: 'UI/FacetChip',
  component: FacetChip,
  args: {
    href: '/ja/music?type=cover',
    selected: false,
    selectedHint: '選択中 — もう一度押すと外れます',
    testId: 'chip',
    children: '歌ってみた 1,234',
  },
  decorators: [
    (Story) => (
      <div className="p-5">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FacetChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const chip = within(canvasElement).getByRole('link', { name: '歌ってみた 1,234' });
    await expect(chip).not.toHaveAttribute('aria-current');
    await expect(chip.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

/** A check mark and words say it, not only the colour. */
export const Selected: Story = {
  args: { selected: true },
  play: async ({ canvasElement, args }) => {
    const chip = within(canvasElement).getByTestId('chip');
    await expect(chip).toHaveAttribute('aria-current', 'true');
    await expect(chip).toHaveTextContent(args.selectedHint);
    await expect(chip.querySelector('svg')).toBeInTheDocument();
  },
};

export const LongLabel: Story = {
  args: { children: 'Include karaoke streams and karaoke Shorts +12,345', selected: true },
  parameters: { joinedSentences: false },
};
