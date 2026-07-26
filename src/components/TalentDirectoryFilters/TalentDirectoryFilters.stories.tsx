import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { TalentDirectoryFilters } from './TalentDirectoryFilters';

const meta = {
  title: 'Talents/TalentDirectoryFilters',
  component: TalentDirectoryFilters,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
  args: {
    lang: 'en',
    filter: {},
    counts: { JP: 42, DEV_IS: 10, EN: 20, ID: 9 },
    locale: 'en' as const,
  },
} satisfies Meta<typeof TalentDirectoryFilters>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated, unfiltered: "All" is the current chip and no clear-all is offered. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-all')).toHaveAttribute('aria-current', 'true');
    await expect(canvas.queryByTestId('talent-clear-filters')).toBeNull();
  },
};

/** A branch is selected: its chip toggles back to the unfiltered href. */
export const BranchSelected: Story = {
  args: { filter: { branch: 'EN' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-EN')).toHaveAttribute('aria-current', 'true');
    // Selecting the active chip again clears the branch.
    await expect(canvas.getByTestId('talent-branch-EN')).toHaveAttribute('href', '/en/talents');
    await expect(canvas.getByTestId('talent-clear-filters')).toBeVisible();
  },
};

/** Search + branch: the branch rides along as a hidden input so it survives a new search. */
export const SearchAndBranch: Story = {
  args: { filter: { q: 'fubu', branch: 'JP' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-search-input')).toHaveValue('fubu');
    const hidden = canvasElement.querySelector('input[type="hidden"][name="branch"]');
    await expect(hidden).toHaveValue('jp');
  },
};

/** Empty: a query nothing matches — every chip shows zero, and the counts stay honest. */
export const NoMatches: Story = {
  args: { filter: { q: 'zzzz' }, counts: { JP: 0, DEV_IS: 0, EN: 0, ID: 0 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-all')).toHaveTextContent('All (0)');
  },
};

/** Japanese locale: JA labels and JA-grouped counts. */
export const Japanese: Story = {
  args: { lang: 'ja', locale: 'ja' as const, labels: ja.talents.filters, filter: { branch: 'JP' } },
};
