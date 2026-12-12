import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildBranchMatrixByYear, emptyBranchMatrixByYear } from '@/domain/branch/branch-matrix';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { BranchMatrix } from './BranchMatrix';
import { OLD_BRANCHES, OLD_COUNTS, STORED_BEFORE_MERGE } from './stored-before-merge';

const meta = {
  title: 'Visualizations/BranchMatrix',
  component: BranchMatrix,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="px-5 py-6 md:px-10">
        <Story />
      </div>
    ),
  ],
  // The component takes the prebuilt matrices (as the pages compute them server-side).
  args: {
    matrixByYear: buildBranchMatrixByYear(HOLOLIVE_DATASET.talents, HOLOLIVE_DATASET.streams),
    labels: ja.collabView.crossBranch,
    locale: 'ja',
    computedAt: '2026-12-03T18:30:00Z',
  },
} satisfies Meta<typeof BranchMatrix>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The sample data: a sentence, the year switch and the 3×3 table. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('matrix-headline')).toHaveTextContent(
      /^JPとENが一緒に出た企画は/,
    );
    await expect(canvas.getByTestId('matrix-computed-at')).toHaveTextContent('2026年12月4日');
    await expect(canvas.getAllByRole('row')).toHaveLength(4);
    // Nothing on the page is wider than the screen.
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** No snapshot date (an old row): the note goes without it. */
export const NoDate: Story = {
  args: { computedAt: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('matrix-computed-at')).not.toBeInTheDocument();
  },
};

/** On a phone: the sentence stops after the first pair, and the years scroll sideways. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: Default.play,
};

/** Large numbers, as on production, so the widest cell is checked. */
export const LargeNumbers: Story = {
  args: {
    matrixByYear: (() => {
      const counts = [13893, 1652, 1251, 1652, 4635, 1248, 1251, 1248, 3702];
      const base = emptyBranchMatrixByYear();
      const all = {
        ...base.all,
        cells: base.all.cells.map((cell, index) => ({ ...cell, sessions: counts[index] })),
        max: 13893,
      };
      return {
        years: [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026],
        all,
        byYear: {},
      };
    })(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('matrix-label-JP-JP')).toHaveTextContent('13,893');
    await expect(canvas.getByTestId('matrix-headline')).toHaveTextContent('1,652回');
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** The same on the narrowest phone. */
export const LargeNumbersPhone: Story = {
  ...LargeNumbers,
  globals: { viewport: { value: 'mobile1' } },
  play: async (context) => {
    await LargeNumbers.play?.(context);
    const canvas = within(context.canvasElement);
    // Each number fits its cell with a gap before the next column's.
    for (const branch of ['JP', 'EN', 'ID']) {
      const cell = canvas.getByTestId(`matrix-label-JP-${branch}`);
      const range = document.createRange();
      range.selectNodeContents(cell);
      const text = range.getBoundingClientRect();
      await expect(cell.getBoundingClientRect().right - text.right).toBeGreaterThanOrEqual(4);
    }
    // Each year is at least 44px to tap.
    const year = canvas.getByTestId('matrix-year-2017');
    await expect(year.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    await expect(year.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

/** In English. */
export const English: Story = {
  args: { labels: en.collabView.crossBranch, locale: 'en' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('matrix-headline')).toHaveTextContent(
      /^JP and EN were in [0-9,]+ collabs together/,
    );
    // On a PC the other pairs follow, as their own sentence (#431).
    await expect(within(canvasElement).getByTestId('matrix-headline').textContent).toMatch(
      /^JP and EN were in [\d,]+ collabs together\. [A-Z]{2} and [A-Z]{2}: [\d,]+, [A-Z]{2} and [A-Z]{2}: [\d,]+\.$/,
    );
  },
};

/** Boundary (#362): a single collab across branches reads "1 collab", not "1 collabs". */
export const EnglishOneCollab: Story = {
  args: {
    labels: en.collabView.crossBranch,
    locale: 'en',
    matrixByYear: buildBranchMatrixByYear(HOLOLIVE_DATASET.talents, [
      {
        id: 'one-collab',
        title: 'One collab',
        hostId: 'pekora',
        startedAt: '2025-03-01T12:00:00Z',
        durationMin: 60,
        kind: 'collab',
        participantIds: ['pekora', 'mori-calliope'],
        tags: [],
      },
    ]),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('matrix-headline')).toHaveTextContent(
      /^JP and EN were in 1 collab together\./,
    );
  },
};

/** Stored while DEV_IS was a branch, and not recomputed yet: it keeps its own axes. */
export const StoredBeforeDevIsMerged: Story = {
  args: { matrixByYear: STORED_BEFORE_MERGE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [row, rowBranch] of OLD_BRANCHES.entries()) {
      for (const [column, columnBranch] of OLD_BRANCHES.entries()) {
        await expect(
          canvas.getByTestId(`matrix-label-${rowBranch}-${columnBranch}`),
        ).toHaveTextContent(String(OLD_COUNTS[row][column]));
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
    await expect(canvas.getByTestId('matrix-empty')).toHaveTextContent(
      'まだ数えられるコラボがありません。',
    );
    await expect(canvas.queryByRole('table')).not.toBeInTheDocument();
  },
};

/**
 * Stored before #426, when it counted videos: hidden until the nightly job counts it
 * again, and the page says that is what it is waiting for.
 */
export const WaitingForRecount: Story = {
  args: { matrixByYear: emptyBranchMatrixByYear(), computedAt: null, waitingForRecount: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('matrix-empty')).toHaveTextContent(
      '数え方を変えたので、毎晩の集計で数え直すのを待っています。',
    );
    await expect(canvas.queryByRole('table')).not.toBeInTheDocument();
  },
};

/** The same on a phone, in English. */
export const WaitingForRecountInEnglish: Story = {
  args: {
    ...WaitingForRecount.args,
    labels: en.collabView.crossBranch,
    locale: 'en',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('matrix-empty')).toHaveTextContent(
      "We changed how collabs are counted. The numbers will be back after tonight's recount.",
    );
  },
};

/**
 * Streams exist but none of them are collabs — a **measured** zero, unlike {@link Empty}.
 * The table renders with its years and all-zero cells, because "we looked and there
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
    await expect(canvas.getByRole('table')).toBeInTheDocument();
    await expect(canvas.queryByTestId('matrix-empty')).not.toBeInTheDocument();
  },
};

export const FiltersByYear: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const yearButtons = canvas
      .getAllByRole('button')
      .filter((b) => /^\d{4}$/.test(b.textContent ?? ''));
    await expect(yearButtons.length).toBeGreaterThan(0);

    await userEvent.click(yearButtons[0]);
    await expect(yearButtons[0]).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('table')).toHaveAccessibleName(
      new RegExp(`${yearButtons[0].textContent}年`),
    );
  },
};
