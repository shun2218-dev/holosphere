import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import type { Talent } from '@/domain/types';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizeTalentNames } from '@/i18n/talent-name';

import { CelebrationCalendar } from './CelebrationCalendar';

const PICTURES = Object.fromEntries(
  TALENT_PICTURES.map((picture) => [
    picture.talentId,
    { videoId: picture.videoId, crop: picture.crop },
  ]),
);
const ROSTER = localizeTalentNames(HOLOLIVE_DATASET.talents, 'ja');
const byId = (id: string): Talent => {
  const found = ROSTER.find((t) => t.id === id);
  if (!found) throw new Error(`no talent ${id}`);
  return found;
};

const meta = {
  title: 'Activity/CelebrationCalendar',
  component: CelebrationCalendar,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  // 4 December 2026: Kureiji Ollie's 6th debut anniversary is today.
  args: {
    talents: ROSTER,
    pictures: PICTURES,
    referenceDate: '2026-12-04',
    labels: ja.activity.celebrations,
    locale: 'ja',
  },
} satisfies Meta<typeof CelebrationCalendar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Today's person large, the next seven days as rows, the rest behind a button. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('celebration-lead-kureiji-ollie')).toHaveTextContent(
      '今日・12月4日',
    );
    await expect(canvas.getByTestId('celebration-row-anya-melfissa')).toHaveTextContent(
      '12月5日・明日',
    );
    const more = canvas.getByTestId('celebration-show-later');
    await userEvent.click(more);
    await expect(more).not.toBeInTheDocument();
  },
};

/** On a phone: the date moves under the name. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
};

/** Two people on the same day: both large. */
export const TwoToday: Story = {
  args: {
    talents: [
      byId('kureiji-ollie'),
      { ...byId('kobo-kanaeru'), birthday: '12-04' },
      byId('anya-melfissa'),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('celebration-lead-kureiji-ollie')).toBeVisible();
    await expect(canvas.getByTestId('celebration-lead-kobo-kanaeru')).toBeVisible();
  },
};

/** Nobody today: the next one leads, with when it is. */
export const NobodyToday: Story = {
  args: {
    talents: [byId('anya-melfissa'), byId('pavolia-reine'), byId('murasaki-shion')],
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('celebration-lead-anya-melfissa'),
    ).toHaveTextContent('次は・12月5日・明日');
  },
};

/** A long name, no picture, and a birthday on the same day as an anniversary. */
export const EdgeCases: Story = {
  args: {
    talents: [
      {
        id: 'long-name',
        name: 'とてもとても長い名前のタレントがここにいますとてもとても長い名前',
        debutDate: '2019-12-04',
        birthday: '12-04',
        color: '#53B0FF',
      },
    ],
    pictures: {},
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('celebration-lead-long-name')).toHaveTextContent(
      '誕生日・デビュー7周年',
    );
  },
};

/** Nothing in the next 30 days: a sentence. */
export const Empty: Story = {
  args: { talents: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('celebration-empty')).toBeVisible();
  },
};

/**
 * English, as the server sends it, for a viewer on Japan's clock or without JavaScript:
 * Japan's dates only, in the same layout as before #431 (#449 review). The note on
 * Japan time is for a viewer on another clock, so it isn't shown.
 */
export const English: Story = {
  args: {
    talents: HOLOLIVE_DATASET.talents,
    labels: en.activity.celebrations,
    locale: 'en',
    timeZone: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('celebration-lead-kureiji-ollie')).toHaveTextContent(
      'Today in Japan · Fri, Dec 4',
    );
    await expect(canvas.getByTestId('celebration-zone-note')).not.toBeVisible();
    await expect(canvas.getByTestId('celebration-zone')).toBeEmptyDOMElement();
    await expect(canvas.getByTestId('celebration-lead-local-kureiji-ollie')).not.toBeVisible();
  },
};

/**
 * #431 (HT-pc): a viewer in New York. Each day stays Japan's, and the browser adds
 * when it starts on their clock.
 */
export const EnglishInNewYork: Story = {
  args: { ...English.args, timeZone: 'America/New_York' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 13 or 14 hours, with daylight saving time.
    await expect(canvas.getByTestId('celebration-zone')).toHaveTextContent(
      /^Your time: New York \(E[SD]T\), 1[34] hours behind Japan\.$/,
    );
    await expect(canvas.getByTestId('celebration-zone-note')).toHaveTextContent(
      /^Dates are in Japan \(JST\)\./,
    );
    await expect(canvas.getByTestId('celebration-lead-local-kureiji-ollie')).toHaveTextContent(
      /^Your time: Thu 1[01]:00\sAM – Fri 1[01]:00\sAM$/,
    );
    await expect(canvas.getByTestId('celebration-row-local-anya-melfissa')).toBeVisible();
  },
};

/** The same on a phone (HT-sp): the viewer's time follows the date under the name. */
export const EnglishInNewYorkPhone: Story = {
  ...EnglishInNewYork,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('celebration-row-anya-melfissa')).toHaveTextContent(
      'Sat, Dec 5 · Tomorrow',
    );
    // On its own line under the date.
    const local = canvas.getByTestId('celebration-row-local-phone-anya-melfissa');
    await expect(local).toBeVisible();
    await expect(local).toHaveTextContent(/^starts Fri 1[01]\sAM your time$/);
  },
};

/**
 * Before hydration, for a viewer whose clock differs from Japan's: the head script has
 * marked `<html>`, so the room for their time is kept, empty (#449 review). Without
 * the mark (the English story) there is no room and no gap.
 */
export const EnglishRoomBeforeHydration: Story = {
  args: English.args,
  globals: { viewport: { value: 'mobile1' } },
  beforeEach: () => {
    document.documentElement.setAttribute('data-viewer-zone', 'other');
    return () => document.documentElement.removeAttribute('data-viewer-zone');
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const zone = canvas.getByTestId('celebration-zone');
    await expect(zone).toBeEmptyDOMElement();
    await expect(zone.getBoundingClientRect().height).toBeGreaterThan(30);
    await expect(canvas.getByTestId('celebration-row-local-phone-anya-melfissa')).toBeVisible();
  },
};

/** Edge: a zone ahead of Japan, on a half hour (Chatham Islands, UTC+12:45 / +13:45). */
export const EnglishAheadOfJapan: Story = {
  args: { ...English.args, timeZone: 'Pacific/Chatham' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('celebration-zone')).toHaveTextContent(
      /hours ahead of Japan\.$/,
    );
  },
};
