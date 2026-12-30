import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { showLinkPending } from '@/components/LinkPendingRing/show-pending';
import { boxesAreRoomy, boxOf } from '@/components/ui/focus-box-checks';
import { checkSearchFocus, checkSearchSize } from '@/components/ui/search-line-checks';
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

/** Empty: a query nothing matches — every branch shows zero, and there is no note. */
export const NoMatches: Story = {
  args: { filter: { q: 'zzzz' }, counts: { JP: 0, EN: 0, ID: 0 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-all')).toHaveTextContent('All 0');
    await expect(canvas.queryByTestId('talent-only-ended')).toBeNull();
  },
};

/** Japanese locale: JA labels and JA-grouped counts. */
export const Japanese: Story = {
  args: { lang: 'ja', locale: 'ja' as const, labels: ja.talents.filters, filter: { branch: 'JP' } },
};

/**
 * Edge (#429): a search that matches only people who graduated or ended their
 * activities, such as 「あくあ」. Every tab counts active talents, so all say 0, and
 * a note says where the result is.
 */
export const OnlyEndedMatch: Story = {
  args: {
    lang: 'ja',
    locale: 'ja' as const,
    labels: ja.talents.filters,
    filter: { q: 'あくあ' },
    counts: { JP: 0, EN: 0, ID: 0 },
    onlyEnded: 1,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-all')).toHaveTextContent('すべて 0');
    await expect(canvas.getByTestId('talent-only-ended')).toHaveTextContent(
      '活動中のタレントには見つかりませんでした。「卒業・活動終了」に1人います。',
    );
  },
};

/** The same in English, with more than one person: the plural form. */
export const OnlyEndedMatchMany: Story = {
  args: { filter: { q: 'shion' }, counts: { JP: 0, EN: 0, ID: 0 }, onlyEnded: 12 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-only-ended')).toHaveTextContent(
      'No active talents match. 12 in Graduated or no longer active',
    );
  },
};

/**
 * Pressed (#490): a branch chip spins just after its label while its list loads,
 * without moving the other chips.
 */
export const PendingChip: Story = {
  args: { lang: 'ja', locale: 'ja' as const, labels: ja.talents.filters },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = canvas.getByTestId('talent-branch-EN');
    const before = canvas.getByTestId('talent-branch-ID').getBoundingClientRect().left;
    showLinkPending(chip);
    const ring = chip.querySelector('[data-link-pending-ring]') as HTMLElement;
    await waitFor(() => expect(getComputedStyle(ring).opacity).toBe('1'));
    await expect(canvas.getByTestId('talent-branch-ID').getBoundingClientRect().left).toBe(before);
  },
};

/** The same on a phone, where the chips are closer together. */
export const PendingChipPhone: Story = {
  ...PendingChip,
  globals: { viewport: { value: 'mobile1' } },
};

/**
 * Reached with the keyboard: 「ID 9」 is narrower than 44px, and still sits in the middle
 * of its box (#521). 「すべて」 starts at the left edge, as the search does.
 */
export const FocusedShortLabel: Story = {
  args: {
    lang: 'ja',
    locale: 'ja' as const,
    labels: ja.talents.filters,
    filter: { branch: 'JP' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const links = canvas.getAllByRole('link');
    await boxesAreRoomy(links);
    await expect(links[0].getBoundingClientRect().left).toBe(
      canvas.getByTestId('talent-search-form').getBoundingClientRect().left,
    );
    const short = canvas.getByTestId('talent-branch-ID');
    await expect(short.getBoundingClientRect().width).toBeLessThan(44);
    canvas.getByTestId('talent-branch-EN').focus();
    await userEvent.tab();
    await expect(short).toHaveFocus();
    await expect(getComputedStyle(short, '::before').outlineStyle).toBe('solid');
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** The same at 320px, with one-digit counts after a search: every branch is short. */
export const FocusedShortLabelPhone: Story = {
  ...FocusedShortLabel,
  args: {
    ...FocusedShortLabel.args,
    filter: { q: 'あ', branch: 'JP' },
    counts: { JP: 1, EN: 4, ID: 9 },
  },
  globals: { viewport: { value: 'mobile1' } },
};

/**
 * Pressed with the keyboard, where the tabs are closest: the focus ring opens to take in
 * the ring that turns, instead of running through it, and stays off the next label.
 */
export const FocusedAndPendingPhone: Story = {
  ...FocusedShortLabelPhone,
  play: async (context) => {
    await FocusedShortLabel.play?.(context);
    const canvas = within(context.canvasElement);
    await userEvent.tab({ shift: true });
    const pressed = canvas.getByTestId('talent-branch-EN');
    await expect(pressed).toHaveFocus();
    showLinkPending(pressed);
    const ring = pressed.querySelector('[data-link-pending-ring]') as HTMLElement;
    await waitFor(() => expect(getComputedStyle(ring).opacity).toBe('1'));
    const box = boxOf(pressed);
    // The ring that turns is inside the frame (not measured itself: it's turning).
    const { left: ringLeft, width: ringWidth } = getComputedStyle(ring);
    const ringEnd =
      pressed.getBoundingClientRect().left +
      Number.parseFloat(ringLeft) +
      Number.parseFloat(ringWidth);
    await expect(box.right).toBeGreaterThanOrEqual(ringEnd);
    // With its own 2px line, the frame still ends clear of the next label.
    await expect(box.right + 2).toBeLessThanOrEqual(
      canvas.getByTestId('talent-branch-ID').getBoundingClientRect().left - 1.5,
    );
  },
};

/** The × empties the box only: the list changes with the next search. */
export const Cleared: Story = {
  args: {
    lang: 'ja',
    locale: 'ja' as const,
    labels: ja.talents.filters,
    filter: { q: 'ふぶき' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '入力を消す' }));
    await expect(canvas.getByRole('searchbox')).toHaveValue('');
    await expect(canvas.getByRole('searchbox')).toHaveFocus();
  },
};

export const LongSearchPhone: Story = {
  args: { filter: { q: 'Hoshimachi Suisei and everyone else' } },
  globals: { viewport: { value: 'mobile1' } },
};

/** Typing: as tall as every other search field, with a thicker line. */
export const FocusedSearch: Story = {
  args: { lang: 'ja', locale: 'ja' as const, labels: ja.talents.filters },
  play: async ({ canvasElement }) => {
    const form = within(canvasElement).getByTestId('talent-search-form');
    await checkSearchSize(form);
    await checkSearchFocus(form);
  },
};

export const FocusedSearchPhone: Story = {
  ...FocusedSearch,
  globals: { viewport: { value: 'mobile1' } },
};
