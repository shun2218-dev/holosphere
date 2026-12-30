import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import {
  checkPendingAvatar,
  inDimmedPage,
  shownOpacity,
} from '@/components/LinkPendingRing/pending-avatar-checks';
import { checkSearchFocus, checkSearchSize } from '@/components/ui/search-line-checks';
import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { compareByDebut } from '@/domain/talent/talent-directory';
import { GENERATION_BRANCH } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';

import { CollabPicker, type PickerTalent } from './CollabPicker';

const PICTURES = new Map(
  TALENT_PICTURES.map((picture) => [
    picture.talentId,
    { videoId: picture.videoId, crop: picture.crop },
  ]),
);

/** Everyone, in the page's order. */
const talentsIn = (locale: Locale): PickerTalent[] =>
  TALENTS.toSorted((a, b) => compareByDebut(a, b, ROSTER_ORDER)).map((talent) => ({
    id: talent.id,
    label: localizedTalentName(talent, locale),
    name: talent.name,
    nameJp: talent.nameJp,
    color: talent.color,
    branch: GENERATION_BRANCH[talent.generation],
    picture: PICTURES.get(talent.id),
  }));

const meta = {
  title: 'Collab/CollabPicker',
  component: CollabPicker,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: {
    talents: talentsIn('ja'),
    selectedId: null,
    intro: ja.collabView.intro,
    labels: ja.collabView.picker,
    locale: 'ja',
  },
} satisfies Meta<typeof CollabPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const fitsTheScreen = async () => {
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
};

/** Nobody chosen: two rows on a PC, then 「78人をすべて見る」. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-picker-show-all')).toHaveTextContent(
      `${TALENTS.length}人をすべて見る`,
    );
    await fitsTheScreen();
  },
};

/** One chosen: a ring round them. */
export const Selected: Story = {
  args: { selectedId: 'hoshimachi-suisei' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('collab-picker-hoshimachi-suisei'),
    ).toHaveAttribute('aria-current', 'true');
  },
};

/** 「すべて見る」 shows everyone. */
export const ShowAll: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const last = canvas.getByTestId(`collab-picker-${talentsIn('ja').at(-1)?.id}`);
    await expect(last).not.toBeVisible();
    await userEvent.click(canvas.getByTestId('collab-picker-show-all'));
    await expect(last).toBeVisible();
  },
};

/** A name narrows the avatars as it is typed. */
export const Search: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox'), 'ぺこ');
    const list = within(canvas.getByTestId('collab-picker-list'));
    await expect(list.getAllByRole('link')).toHaveLength(1);
  },
};

/** No name matches. */
export const NoMatch: Story = {
  args: { initialQuery: 'zzzz' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('collab-picker-empty')).toBeVisible();
  },
};

/** No talents at all. */
export const Empty: Story = {
  args: { talents: [] },
};

/** On a phone: one row that scrolls sideways, and never widens the page. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { selectedId: 'hoshimachi-suisei' },
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByTestId('collab-picker-list');
    await expect(list.scrollWidth).toBeGreaterThan(list.clientWidth);
    // Everyone is in the row already, so there is nothing to show.
    await expect(within(canvasElement).getByTestId('collab-picker-show-all')).not.toBeVisible();
    await fitsTheScreen();
  },
};

/** On a phone, someone far along the row is chosen: the row scrolls to put them in the middle. */
export const PhoneSelectedFar: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { selectedId: talentsIn('ja')[50].id },
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByTestId('collab-picker-list');
    const item = within(canvasElement).getByTestId(`collab-picker-${talentsIn('ja')[50].id}`);
    await expect(list.scrollLeft).toBeGreaterThan(0);
    const listBox = list.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    await expect(itemBox.left).toBeGreaterThanOrEqual(listBox.left);
    await expect(itemBox.right).toBeLessThanOrEqual(listBox.right);
    // Only the row scrolled, not the page.
    await expect(window.scrollY).toBe(0);
    await fitsTheScreen();
  },
};

/** The branch tabs are at least 44px wide, 「ID」 too. */
export const BranchTabs: Story = {
  play: async ({ canvasElement }) => {
    const tab = within(canvasElement).getByTestId('collab-picker-branch-ID');
    const box = tab.getBoundingClientRect();
    await expect(box.width).toBeGreaterThanOrEqual(44);
    await expect(box.height).toBeGreaterThanOrEqual(44);
  },
};

/** Opened by `?all=1`, as 「すべて見る」 does without JavaScript. */
export const OpenedFromTheUrl: Story = {
  args: { initialExpanded: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const last = canvas.getByTestId(`collab-picker-${talentsIn('ja').at(-1)?.id}`);
    await expect(last).toBeVisible();
    await expect(canvas.getByTestId('collab-picker-show-fewer')).toBeInTheDocument();
  },
};

/**
 * A partner chosen on the map while a search and a branch tab would hide them: both
 * are cleared, so the new choice is in the list.
 */
export const ChosenOnTheMap: Story = {
  render: function ChosenOnTheMap(args) {
    const [selectedId, setSelectedId] = useState<string | null>('pekora');
    return (
      <>
        <button type="button" onClick={() => setSelectedId('mori-calliope')}>
          Choose Calliope on the map
        </button>
        <CollabPicker {...args} selectedId={selectedId} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('collab-picker-branch-JP'));
    await userEvent.type(canvas.getByRole('searchbox'), 'ぺこ');
    await userEvent.click(canvas.getByRole('button', { name: 'Choose Calliope on the map' }));
    await expect(canvas.getByRole('searchbox')).toHaveValue('');
    await expect(canvas.getByTestId('collab-picker-mori-calliope')).toHaveAttribute(
      'aria-current',
      'true',
    );
    await fitsTheScreen();
  },
};

/** The same on the narrowest phone: the row scrolls to the new choice, the page stays put. */
export const ChosenOnTheMapPhone: Story = {
  ...ChosenOnTheMap,
  globals: { viewport: { value: 'mobile1' } },
};

/** In English, where the names are long. */
export const English: Story = {
  args: {
    talents: talentsIn('en'),
    labels: en.collabView.picker,
    locale: 'en',
    intro: en.collabView.intro,
  },
  play: fitsTheScreen,
};

/**
 * Pressed (#490, #524): a dark veil and a ring cover the アバター someone chose, while
 * their map loads. The others are left as they are.
 */
export const Pending: Story = {
  args: { selectedId: 'hoshimachi-suisei' },
  play: async ({ canvasElement }) => {
    await checkPendingAvatar(within(canvasElement).getByTestId('collab-picker-miko'));
    await expect(canvasElement.querySelectorAll('[data-pending]')).toHaveLength(1);
    await fitsTheScreen();
  },
};

/** The same on a phone, in the row that scrolls sideways. */
export const PendingPhone: Story = {
  ...Pending,
  globals: { viewport: { value: 'mobile1' } },
};

/** As on the site, where the rest of the page dims too: the one pressed stays bright. */
export const PendingInADimmedPage: Story = {
  ...inDimmedPage,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const person = await checkPendingAvatar(canvas.getByTestId('collab-picker-miko'));
    await expect(shownOpacity(within(person).getByText('さくらみこ'))).toBe(1);
    for (const other of [
      canvas.getByTestId('collab-picker-fubuki'),
      canvas.getByRole('searchbox'),
    ]) {
      await waitFor(() => expect(shownOpacity(other)).toBeCloseTo(0.55, 2));
    }
  },
};

/** The × empties the search: everyone is back, and focus is in the box. */
export const Cleared: Story = {
  args: { initialQuery: 'ぺこ' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = within(canvas.getByTestId('collab-picker-list'));
    await expect(list.getAllByRole('link')).toHaveLength(1);
    await userEvent.click(canvas.getByRole('button', { name: ja.collabView.picker.clearText }));
    await expect(list.getAllByRole('listitem').length).toBeGreaterThan(1);
    await expect(canvas.getByRole('searchbox')).toHaveFocus();
  },
};

/** Typing: as tall as every other search field, with a thicker line. */
export const FocusedSearch: Story = {
  play: async ({ canvasElement }) => {
    const form = within(canvasElement).getByRole('search');
    await checkSearchSize(form);
    await checkSearchFocus(form);
  },
};

export const FocusedSearchPhone: Story = {
  ...FocusedSearch,
  globals: { viewport: { value: 'mobile1' } },
};

/** Beside the empty map, the search is the same size. */
export const FocusedSearchCompact: Story = { ...FocusedSearch, args: { compact: true } };
