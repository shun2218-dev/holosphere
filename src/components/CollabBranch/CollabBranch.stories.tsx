import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { CollabPicker, type PickerTalent } from '@/components/CollabPicker/CollabPicker';
import { HOLOLIVE_DATASET } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { buildCollaborationGraph } from '@/domain/graph-build';
import { compareByDebut } from '@/domain/talent/talent-directory';
import { GENERATION_BRANCH } from '@/domain/types';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';

import { CollabBranchGraph, CollabBranchProvider } from './CollabBranch';

const talents = HOLOLIVE_DATASET.talents.toSorted((a, b) => compareByDebut(a, b, ROSTER_ORDER));
const graph = buildCollaborationGraph(talents, HOLOLIVE_DATASET.streams);
const pickerTalents: PickerTalent[] = talents.map((talent) => ({
  id: talent.id,
  label: localizedTalentName(talent, 'ja'),
  name: talent.name,
  nameJp: talent.nameJp,
  color: talent.color,
  branch: GENERATION_BRANCH[talent.generation],
}));

/** The picker and the whole-roster graph, as the collab view puts them together. */
function PickerAndGraph({ withProvider = true }: { withProvider?: boolean }) {
  const body = (
    <>
      <CollabPicker
        talents={pickerTalents}
        selectedId={null}
        intro={ja.collabView.intro}
        labels={ja.collabView.picker}
        locale="ja"
      />
      <CollabBranchGraph
        graph={graph}
        labels={ja.collaborationGraph}
        lang="ja"
        className="mx-auto mt-6 w-full max-w-3xl text-white"
      />
    </>
  );
  return withProvider ? <CollabBranchProvider>{body}</CollabBranchProvider> : body;
}

const meta = {
  title: 'Talent/CollabBranch',
  component: PickerAndGraph,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PickerAndGraph>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Everyone at first; the picker's EN tab leaves only EN on the graph. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('graph-node-pekora')).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId('collab-picker-branch-EN'));
    await expect(canvas.queryByTestId('graph-node-pekora')).not.toBeInTheDocument();
    await expect(canvas.getByTestId('graph-node-mori-calliope')).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId('collab-picker-branch-all'));
    await expect(canvas.getByTestId('graph-node-pekora')).toBeInTheDocument();
  },
};

/** On a phone, with one branch chosen. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId('collab-picker-branch-ID'));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** Without the provider the graph shows everyone and the tabs only narrow the picker. */
export const WithoutProvider: Story = {
  args: { withProvider: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('collab-picker-branch-EN'));
    await expect(canvas.getByTestId('graph-node-pekora')).toBeInTheDocument();
  },
};
