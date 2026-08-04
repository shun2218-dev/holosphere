import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildBranchMatrixByYear } from '@/domain/branch/branch-matrix';

import { BranchMatrix } from './BranchMatrix';

const meta = {
  title: 'Visualizations/BranchMatrix',
  component: BranchMatrix,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24 }}>
        <Story />
      </div>
    ),
  ],
  // The component takes the prebuilt matrices (as the pages compute them server-side).
  args: {
    matrixByYear: buildBranchMatrixByYear(HOLOLIVE_DATASET.talents, HOLOLIVE_DATASET.streams),
  },
} satisfies Meta<typeof BranchMatrix>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const FiltersByYear: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Year chips are labelled with a 4-digit year; pick the first one present.
    const yearChips = canvas
      .getAllByRole('button')
      .filter((b) => /^\d{4}$/.test(b.textContent ?? ''));
    await expect(yearChips.length).toBeGreaterThan(0);

    await userEvent.click(yearChips[0]);
    await expect(yearChips[0]).toHaveAttribute('aria-pressed', 'true');
  },
};
