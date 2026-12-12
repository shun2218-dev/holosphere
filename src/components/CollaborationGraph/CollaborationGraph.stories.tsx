import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';
import { HOLOLIVE_DATASET } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { buildCollaborationGraph } from '@/domain/graph-build';
import { compareByDebut } from '@/domain/talent/talent-directory';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizeTalentNames } from '@/i18n/talent-name';

import { CollaborationGraph } from './CollaborationGraph';

/** In the same order as on the page. */
const talents = HOLOLIVE_DATASET.talents.toSorted((a, b) => compareByDebut(a, b, ROSTER_ORDER));
const graph = buildCollaborationGraph(talents, HOLOLIVE_DATASET.streams);

const meta = {
  title: 'Visualizations/CollaborationGraph',
  component: CollaborationGraph,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <div
        style={{
          // The centered layout keeps 16px on each side.
          width: 'min(560px, calc(100vw - 32px))',
          padding: 16,
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CollaborationGraph>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { graph },
};

/**
 * Boundary (#362): a talent with one collaborator and one collab. Each dot's spoken
 * name says "1 collaborator across 1 collab", never "1 collaborators" or "1 collabs".
 */
export const OneCollabInEnglish: Story = {
  args: {
    graph: {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === 'pekora' ? { ...node, degree: 1, sessionCount: 1 } : node,
      ),
    },
    labels: en.collaborationGraph,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('graph-node-pekora')).toHaveAttribute(
      'aria-label',
      'Usada Pekora — 1 collaborator across 1 collab',
    );
    for (const node of canvas.getAllByRole('button')) {
      await expect(node.getAttribute('aria-label') ?? '').not.toMatch(/\b1 collab(orator)?s\b/);
    }
  },
};

export const EmptyDataset: Story = {
  args: { graph: buildCollaborationGraph([], []) },
};

/** The same graph with the Japanese dictionary's labels wired in. */
export const Japanese: Story = {
  args: { graph, labels: ja.collaborationGraph },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The graph has no filter of its own: the picker's branch tabs filter it (#418).
    await expect(canvas.queryAllByRole('checkbox')).toHaveLength(0);
    await expect(canvas.queryByTestId('branch-filter-JP')).not.toBeInTheDocument();
    await expect(canvas.getByTestId('graph-legend')).toHaveTextContent(
      ja.collaborationGraph.legend,
    );
  },
};

/** Filtered to one branch, as the picker's EN tab does. */
export const OneBranch: Story = {
  args: { graph, labels: ja.collaborationGraph, branch: 'EN' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('graph-node-pekora')).not.toBeInTheDocument();
    await expect(canvas.getByTestId('graph-node-mori-calliope')).toBeInTheDocument();
  },
};

/** A branch with nobody in it. */
export const EmptyBranch: Story = {
  args: {
    graph: buildCollaborationGraph(
      talents.filter((talent) => talent.id === 'pekora' || talent.id === 'marine'),
      HOLOLIVE_DATASET.streams,
    ),
    labels: ja.collaborationGraph,
    branch: 'ID',
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('graph-empty')).toHaveTextContent(
      ja.collaborationGraph.empty,
    );
  },
};

/** A new talent with no streams is only a dot. Her card shows the unit's long name. */
export const NewTalentSelected: Story = {
  args: {
    graph: buildCollaborationGraph(localizeTalentNames(talents, 'ja'), HOLOLIVE_DATASET.streams),
    labels: ja.collaborationGraph,
    lang: 'ja',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('graph-node-achichi-mela'));
    const card = canvas.getByTestId('graph-info-card');
    await expect(card).toHaveTextContent('熱千めら');
    await expect(card).toHaveTextContent('アソビ★まわり隊！');
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  },
};

/** The same in English, on the narrowest phone. */
export const NewTalentSelectedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { graph, labels: en.collaborationGraph, lang: 'en' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('graph-node-achichi-mela'));
    const card = canvas.getByTestId('graph-info-card');
    await expect(card).toHaveTextContent('ASOBI★MAWARI-TAI!');
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  },
};

export const SelectsTalentOnClick: Story = {
  args: { graph },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const node = canvas.getByTestId('graph-node-pekora');

    // Not selected initially.
    await expect(node).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(node);
    await expect(node).toHaveAttribute('aria-pressed', 'true');

    // Clicking again clears the selection (toggle behavior).
    await userEvent.click(node);
    await expect(node).toHaveAttribute('aria-pressed', 'false');
  },
};
