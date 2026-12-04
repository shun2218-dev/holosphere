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
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
  args: {
    lang: 'en',
    filter: {},
    // Active people only, as the page counts them (#429).
    counts: { JP: 43, EN: 15, ID: 9 },
    locale: 'en' as const,
  },
} satisfies Meta<typeof TalentDirectoryFilters>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated, unfiltered: "All" is current, and there is nothing to clear. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-all')).toHaveAttribute('aria-current', 'true');
    await expect(canvas.queryByTestId('talent-clear-filters')).toBeNull();
  },
};

/** A branch is selected: selecting it again, or "All", clears it. */
export const BranchSelected: Story = {
  args: { filter: { branch: 'EN' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-EN')).toHaveAttribute('aria-current', 'true');
    // Selecting the active chip again clears the branch.
    await expect(canvas.getByTestId('talent-branch-EN')).toHaveAttribute('href', '/en/talents');
    await expect(canvas.getByTestId('talent-branch-all')).toHaveAttribute('href', '/en/talents');
    await expect(canvas.queryByTestId('talent-clear-filters')).toBeNull();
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
    await expect(canvas.getByTestId('talent-clear-filters')).toBeVisible();
  },
};

/** Empty: a query nothing matches — every branch shows zero, and the counts stay honest. */
export const NoMatches: Story = {
  args: { filter: { q: 'zzzz' }, counts: { JP: 0, EN: 0, ID: 0 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-all')).toHaveTextContent('All 0');
  },
};

/** Japanese locale: JA labels and JA-grouped counts. */
export const Japanese: Story = {
  args: { lang: 'ja', locale: 'ja' as const, labels: ja.talents.filters, filter: { branch: 'JP' } },
};
