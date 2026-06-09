import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';
import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildCollaborationGraph } from '@/domain/graph';
import ja from '@/i18n/dictionaries/ja.json';

import { CollaborationGraph } from './CollaborationGraph';

const graph = buildCollaborationGraph(HOLOLIVE_DATASET.talents, HOLOLIVE_DATASET.streams);

const meta = {
  title: 'Visualizations/CollaborationGraph',
  component: CollaborationGraph,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <div
        style={{
          width: 560,
          color: '#e5e7eb',
          background: '#0b0b14',
          padding: 16,
          borderRadius: 12,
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

export const EmptyDataset: Story = {
  args: { graph: buildCollaborationGraph([], []) },
};

/** The same graph with the Japanese dictionary's labels wired in. */
export const Japanese: Story = {
  args: { graph, labels: ja.collaborationGraph },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The advanced-settings disclosure shows the localized label.
    await expect(canvas.getByText(ja.collaborationGraph.advancedSettings)).toBeInTheDocument();
    await expect(canvas.getByText(ja.collaborationGraph.show)).toBeInTheDocument();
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
