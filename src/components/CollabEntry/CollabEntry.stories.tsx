import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { CollabPicker, type PickerTalent } from '@/components/CollabPicker/CollabPicker';
import { TALENTS } from '@/data/hololive';
import { ROSTER_ORDER } from '@/data/roster-order';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { compareByDebut, groupTalentsByBranch } from '@/domain/talent/talent-directory';
import { GENERATION_BRANCH } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';

import { CollabEntry, type CollabSuggestedPerson } from './CollabEntry';

const PICTURES = new Map(
  TALENT_PICTURES.map((picture) => [
    picture.talentId,
    { videoId: picture.videoId, crop: picture.crop },
  ]),
);

/** Everyone, in the page's order, as the view gives the picker. */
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

/**
 * These people in roster order (branch, generation, debut, roster file), as the view
 * puts the ids from `getCollabSuggestions`: never by count (`docs/OOUI_MODEL.md` §6.1).
 */
const suggested = (ids: readonly string[], locale: Locale = 'ja'): CollabSuggestedPerson[] => {
  for (const id of ids) {
    if (!TALENTS.some((talent) => talent.id === id)) throw new Error(`No talent ${id}`);
  }
  return groupTalentsByBranch(
    TALENTS.filter((talent) => ids.includes(talent.id)),
    ROSTER_ORDER,
  ).flatMap((group) =>
    group.talents.map((talent) => ({
      id: talent.id,
      name: localizedTalentName(talent, locale),
      color: talent.color,
      picture: PICTURES.get(talent.id),
    })),
  );
};

/** The eight in the hi-fi (B-1). */
const EIGHT = [
  'miko',
  'hoshimachi-suisei',
  'fubuki',
  'towa',
  'noel',
  'oozora-subaru',
  'omaru-polka',
  'watame',
];

/** The longest names on the roster, in English. */
const LONG = [
  'elizabeth-rose-bloodflame',
  'nerissa-ravencroft',
  'cecilia-immergreen',
  'fuwawa-abyssgard',
  'mococo-abyssgard',
  'airani-iofifteen',
  'takanashi-kiara',
  'kaela-kovalskia',
];

const PHONES = {
  phone320: { name: 'Phone 320', styles: { width: '320px', height: '720px' } },
  phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
};

const meta = {
  title: 'Collab/CollabEntry',
  component: CollabEntry,
  parameters: { layout: 'fullscreen', viewport: { options: PHONES } },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: {
    suggestions: suggested(EIGHT),
    picker: (
      <CollabPicker
        talents={talentsIn('ja')}
        selectedId={null}
        compact
        labels={ja.collabView.picker}
        locale="ja"
      />
    ),
    labels: ja.collabView.entry,
    locale: 'ja',
  },
} satisfies Meta<typeof CollabEntry>;

export default meta;
type Story = StoryObj<typeof meta>;

const overlaps = (a: DOMRect, b: DOMRect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * No name touches any アバター (its own, a neighbour's), the empty middle, the caption or
 * another name; each name is at least partly shown.
 */
const namesClear = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const avatars = [
    ...canvasElement.querySelectorAll(
      '[data-testid^="collab-entry-suggestion-"] > span:first-child',
    ),
  ].map((avatar) => avatar.getBoundingClientRect());
  const names = canvas
    .queryAllByTestId('collab-entry-name')
    .map((name) => name.getBoundingClientRect());
  const fixed = [canvas.getByTestId('collab-entry-centre').getBoundingClientRect()];
  const caption = canvas.queryByTestId('collab-entry-caption');
  if (caption) fixed.push(caption.getBoundingClientRect());
  await expect(names.length).toBe(avatars.length);
  for (const [index, name] of names.entries()) {
    await expect(name.width).toBeGreaterThan(0);
    for (const avatar of [...avatars, ...fixed]) await expect(overlaps(name, avatar)).toBe(false);
    for (const other of names.slice(index + 1)) await expect(overlaps(name, other)).toBe(false);
  }
};

/** No part of the page is wider than the screen. */
const fitsTheScreen = async () => {
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
};

/**
 * Nobody chosen (B-1): the empty middle asking who goes there, eight people who did many
 * collabs in the last 30 days round it in roster order with no lines and no counts, and
 * the picker beside the map.
 */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: '誰を中心にしますか' })).toBeVisible();
    await expect(canvas.getByTestId('collab-entry-centre')).toHaveTextContent(
      /^誰を中心に\sしますか$/,
    );
    await expect(canvas.getByTestId('collab-entry-caption')).toHaveTextContent(
      'この30日でコラボが多いタレント',
    );
    const links = canvasElement.querySelectorAll('[data-testid^="collab-entry-suggestion-"]');
    await expect(links).toHaveLength(8);
    // Each puts them in the middle: the picker's own link.
    const miko = canvas.getByTestId('collab-entry-suggestion-miko');
    await expect(miko).toHaveAttribute('href', '/ja/talents?view=collab&talent=miko');
    // No count and no rank: just who they are (OOUI_MODEL §6.1).
    await expect(miko).toHaveAccessibleName('さくらみこを真ん中にする');
    // Roster order, not the order of their counts: Suisei (gen 0, debut 2018-03) first.
    await expect(
      [...links].map((link) => link.getAttribute('data-testid')?.replace(/^.*-suggestion-/, '')),
    ).toEqual(suggested(EIGHT).map((person) => person.id));
    await expect(links[0]).toHaveAttribute(
      'data-testid',
      'collab-entry-suggestion-hoshimachi-suisei',
    );
    // The first in roster order straight up, above the middle, and the rest clockwise.
    const middle = canvas.getByTestId('collab-entry-centre').getBoundingClientRect();
    const top = links[0].getBoundingClientRect();
    await expect(top.bottom).toBeLessThan(middle.top);
    await expect(Math.abs(top.x + top.width / 2 - (middle.x + middle.width / 2))).toBeLessThan(2);
    // No lines: nobody is measured against the empty middle.
    await expect(canvasElement.querySelectorAll('line')).toHaveLength(0);
    // The picker sits beside the map on a PC.
    const picker = canvas.getByTestId('collab-picker').getBoundingClientRect();
    const map = canvas.getByTestId('collab-entry-map').getBoundingClientRect();
    await expect(picker.left).toBeGreaterThanOrEqual(map.right);
    await namesClear(canvasElement);
    await fitsTheScreen();
  },
};

/** Fewer than eight had a collab in the last 30 days: as many as there are, evenly round. */
export const FewerThanEight: Story = {
  args: { suggestions: suggested(EIGHT.slice(0, 3)) },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelectorAll('[data-testid^="collab-entry-suggestion-"]'),
    ).toHaveLength(3);
    await namesClear(canvasElement);
  },
};

/** Just one. */
export const One: Story = {
  args: { suggestions: suggested(['miko']) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-entry-suggestion-miko')).toHaveAccessibleName(
      'さくらみこを真ん中にする',
    );
  },
};

/** Nobody had a collab in the last 30 days: one line in the caption’s place, the empty middle and the picker. */
export const Nobody: Story = {
  args: { suggestions: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-entry-centre')).toBeVisible();
    await expect(canvas.getByText('この30日のコラボは確認できませんでした。')).toBeVisible();
    await expect(canvas.queryByTestId('collab-entry-caption')).not.toBeInTheDocument();
    await expect(canvas.queryByTestId('collab-entry-suggestions')).not.toBeInTheDocument();
    await expect(canvas.getByTestId('collab-picker')).toBeVisible();
  },
};

const englishPicker = (
  <CollabPicker
    talents={talentsIn('en')}
    selectedId={null}
    compact
    labels={en.collabView.picker}
    locale="en"
  />
);

/** In English. */
export const English: Story = {
  args: {
    suggestions: suggested(EIGHT, 'en'),
    picker: englishPicker,
    labels: en.collabView.entry,
    locale: 'en',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Who goes in the middle?' })).toBeVisible();
    await expect(canvas.getByTestId('collab-entry-caption')).toHaveTextContent(
      'Lots of collabs in the last 30 days',
    );
    await expect(canvas.getByTestId('collab-entry-suggestion-miko')).toHaveAccessibleName(
      'Put Sakura Miko in the middle',
    );
    await namesClear(canvasElement);
  },
};

/** The longest names on the roster, in English: cut short, clear of every アバター. */
export const LongNames: Story = {
  args: { ...English.args, suggestions: suggested(LONG, 'en') },
  play: async ({ canvasElement }) => {
    await namesClear(canvasElement);
    await fitsTheScreen();
  },
};

/** The same on the narrowest phone (#422). */
export const LongNamesPhone320: Story = {
  ...LongNames,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    await expect(window.innerWidth).toBe(320);
    await namesClear(canvasElement);
    await fitsTheScreen();
  },
};

/**
 * On a phone: the question first, then the map, then the picker below it (B-1 phone).
 * The narrowest phone.
 */
export const Phone320: Story = {
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    await expect(window.innerWidth).toBe(320);
    const canvas = within(canvasElement);
    const heading = canvas.getByRole('heading', { name: '誰を中心にしますか' });
    const map = canvas.getByTestId('collab-entry-map').getBoundingClientRect();
    const picker = canvas.getByTestId('collab-picker').getBoundingClientRect();
    await expect(heading.getBoundingClientRect().bottom).toBeLessThanOrEqual(map.top);
    await expect(picker.top).toBeGreaterThanOrEqual(map.bottom);
    // At least 44px to tap each one.
    for (const link of canvasElement.querySelectorAll(
      '[data-testid^="collab-entry-suggestion-"]',
    )) {
      const after = getComputedStyle(link, '::after');
      await expect(Number.parseFloat(after.width)).toBeGreaterThanOrEqual(44);
    }
    await namesClear(canvasElement);
    await fitsTheScreen();
  },
};

/** A common phone width. */
export const Phone390: Story = {
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvasElement }) => {
    await expect(window.innerWidth).toBe(390);
    await namesClear(canvasElement);
    await fitsTheScreen();
  },
};

/** In English on the narrowest phone: the middle's question fits inside it. */
export const EnglishPhone320: Story = {
  ...English,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const centre = canvas.getByTestId('collab-entry-centre');
    const text = centre.firstElementChild?.getBoundingClientRect();
    const box = centre.getBoundingClientRect();
    await expect(text && text.width <= box.width && text.height <= box.height).toBe(true);
    await namesClear(canvasElement);
    await fitsTheScreen();
  },
};

/** Nobody, in English on the narrowest phone: the line stays on one line, inside the page. */
export const NobodyEnglishPhone320: Story = {
  args: { suggestions: [], labels: en.collabView.entry, locale: 'en', picker: englishPicker },
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByText('No collabs found in the last 30 days.');
    await expect(line).toBeVisible();
    const box = line.getBoundingClientRect();
    await expect(box.left).toBeGreaterThanOrEqual(0);
    await expect(box.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};
