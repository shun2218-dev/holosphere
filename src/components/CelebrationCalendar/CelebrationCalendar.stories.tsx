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
        generation: 'gen0',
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

/** English. */
export const English: Story = {
  args: {
    talents: HOLOLIVE_DATASET.talents,
    labels: en.activity.celebrations,
    locale: 'en',
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('celebration-lead-kureiji-ollie'),
    ).toHaveTextContent('Today · Dec 4');
  },
};
