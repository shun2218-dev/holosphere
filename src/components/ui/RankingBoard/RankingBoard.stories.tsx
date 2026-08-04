import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentChip } from '@/components/TalentChip/TalentChip';
import { talentRef } from '@/domain/view/refs';

import { RankingBoard } from './RankingBoard';

const meta = {
  title: 'UI/RankingBoard',
  component: RankingBoard,
  decorators: [
    (Story) => (
      <div className="max-w-xl bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RankingBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

const FOOTNOTE =
  "Ranked by how much each stream is accelerating versus its own talent's recent pace — so any oshi can rise, not just the biggest.";

function row(id: string, name: string, color: string, metric: string) {
  return (
    <li key={id} className="flex items-center gap-3 py-3">
      <span className="w-9 shrink-0 text-center text-sm font-bold tabular-nums text-fuchsia-300">
        {id}
      </span>
      <div className="min-w-0 flex-1">
        <TalentChip talent={talentRef(name.toLowerCase(), { name, color })} />
        <span className="block truncate text-sm font-semibold text-white/90">
          A stream by {name}
        </span>
      </div>
      <span className="shrink-0 text-xs tabular-nums text-white/45">{metric}</span>
    </li>
  );
}

/** The ordinary case: rows, the ordering footnote, and the provenance line. */
export const Populated: Story = {
  args: {
    testId: 'board',
    empty: false,
    emptyText: 'Nothing yet.',
    listAria: "Streams rising fastest relative to each talent's own recent pace",
    footnote: FOOTNOTE,
    dataAsOf: 'Data as of 4 Aug 2026',
    children: [
      row('#1', 'Pekora', '#65c3e8', '4.1K views/day'),
      row('#2', 'Marine', '#e0304f', '2.4K views/day'),
      row('#3', 'Tiny Oshi', '#ff5fa2', '80 views/day'),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('board-footnote')).toBeInTheDocument();
    await expect(canvas.getByTestId('board-as-of')).toBeInTheDocument();
  },
};

/**
 * Empty: encouraging copy, not a zero and not a bare "no results". The footnote
 * and provenance are suppressed — there is no ordering to qualify yet.
 */
export const Empty: Story = {
  args: {
    testId: 'board',
    empty: true,
    emptyText:
      "Nothing's taking off just yet — momentum appears here as fresh view counts roll in over the next sweeps.",
    listAria: 'Rising streams',
    footnote: FOOTNOTE,
    dataAsOf: 'Data as of 4 Aug 2026',
    children: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('board-empty')).toBeInTheDocument();
    await expect(canvas.queryByTestId('board-footnote')).not.toBeInTheDocument();
  },
};

/**
 * Boundary: a single row and no compute time. The provenance line is omitted
 * rather than invented, and one row still reads as a list.
 */
export const SingleRowNoProvenance: Story = {
  args: {
    testId: 'board',
    empty: false,
    emptyText: 'Nothing yet.',
    listAria: 'Rising streams',
    footnote: FOOTNOTE,
    dataAsOf: null,
    children: [row('#1', 'Pekora', '#65c3e8', '4.1K views/day')],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('board-as-of')).not.toBeInTheDocument();
  },
};
