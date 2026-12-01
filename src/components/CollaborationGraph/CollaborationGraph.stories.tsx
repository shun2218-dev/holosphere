import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';
import { HOLOLIVE_DATASET } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { buildCollaborationGraph } from '@/domain/graph';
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
    // Its list ends with the newest unit: by debut, then the roster file.
    const [jp] = canvasElement.querySelectorAll('fieldset');
    const names = [...jp.querySelectorAll('label')].map((label) => label.textContent);
    await expect(names.slice(-4)).toEqual([
      'Achichi Mela',
      'Sorashina Sopia',
      'Suzuna Tsuzuri',
      'Hyakuto Kyoko',
    ]);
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
