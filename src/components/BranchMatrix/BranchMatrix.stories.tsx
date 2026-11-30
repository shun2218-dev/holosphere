import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildBranchMatrixByYear, emptyBranchMatrixByYear } from '@/domain/branch/branch-matrix';

import { BranchMatrix } from './BranchMatrix';
import { OLD_BRANCHES, OLD_COUNTS, STORED_BEFORE_MERGE } from './stored-before-merge';

const meta = {
  title: 'Visualizations/BranchMatrix',
  component: BranchMatrix,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b1226', padding: 24 }}>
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

/** Stored while DEV_IS was a branch, and not recomputed yet: it keeps its own axes. */
export const StoredBeforeDevIsMerged: Story = {
  args: { matrixByYear: STORED_BEFORE_MERGE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Each number is under its column's name and beside its row's.
    const centre = (el: Element) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    };
    const svg = canvas.getByRole('img');
    for (const [row, rowBranch] of OLD_BRANCHES.entries()) {
      for (const [column, columnBranch] of OLD_BRANCHES.entries()) {
        const cell = canvas.getByTestId(`matrix-label-${rowBranch}-${columnBranch}`);
        await expect(cell).toHaveTextContent(String(OLD_COUNTS[row][column]));
        const [columnName, rowName] = [columnBranch, rowBranch].map((branch) =>
          within(svg as HTMLElement).getAllByText(branch),
        );
        await expect(Math.abs(centre(cell).x - centre(columnName[0]).x)).toBeLessThan(2);
        await expect(Math.abs(centre(cell).y - centre(rowName[1]).y)).toBeLessThan(4);
      }
    }
  },
};

/**
 * Nothing computed yet — the nightly `branch_matrix` rollup has not run (a fresh DB), or
 * the roster genuinely has no collabs. A grid of zeros would read as a measured zero, so
 * the board says so in words instead (#190).
 */
export const Empty: Story = {
  args: { matrixByYear: emptyBranchMatrixByYear() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('matrix-empty')).toBeInTheDocument();
    await expect(canvas.queryByRole('img')).not.toBeInTheDocument();
  },
};

/**
 * Streams exist but none of them are collabs — a **measured** zero, unlike {@link Empty}.
 * The grid renders with its year chips and all-zero cells, because "we looked and there
 * were none" is a different statement from "we have not looked yet".
 */
export const SoloOnly: Story = {
  args: {
    matrixByYear: buildBranchMatrixByYear(
      HOLOLIVE_DATASET.talents,
      HOLOLIVE_DATASET.streams.filter((stream) => stream.kind === 'solo'),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('img')).toBeInTheDocument();
    await expect(canvas.queryByTestId('matrix-empty')).not.toBeInTheDocument();
  },
};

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
