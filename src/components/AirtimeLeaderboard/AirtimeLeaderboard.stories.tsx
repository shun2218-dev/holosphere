import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildAirtimeLeaderboard } from '@/domain/talent/leaderboard';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizeTalentNames, sharedChannelNote } from '@/i18n/talent-name';

import { AirtimeLeaderboard } from './AirtimeLeaderboard';

const ENTRIES = buildAirtimeLeaderboard(
  localizeTalentNames(HOLOLIVE_DATASET.talents, 'ja'),
  HOLOLIVE_DATASET.streams,
);

const meta = {
  title: 'Activity/AirtimeLeaderboard',
  component: AirtimeLeaderboard,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: {
    entries: ENTRIES,
    sortNames: new Map(HOLOLIVE_DATASET.talents.map((talent) => [talent.id, talent.name])),
    labels: ja.activity.airtime,
    locale: 'ja',
  },
} satisfies Meta<typeof AirtimeLeaderboard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed until asked for, with the note saying what opening it shows. */
export const Closed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('airtime-leaderboard')).not.toHaveAttribute('open');
    await expect(canvas.getByTestId('airtime-note')).toBeVisible();
  },
};

/** Opened: by branch, in name order, with no rank. */
export const Opened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const details = canvas.getByTestId('airtime-leaderboard');
    const summary = details.querySelector('summary');
    if (!summary) throw new Error('no summary');
    await userEvent.click(summary);
    await expect(details).toHaveAttribute('open');
    await expect(canvas.getByRole('heading', { name: 'JP' })).toBeVisible();
  },
};

/** Opened on a phone: one column. */
export const OpenedPhone: Story = {
  ...Opened,
  globals: { viewport: { value: 'mobile1' } },
};

/** One talent with a single short stream. */
export const Single: Story = {
  args: {
    entries: [
      {
        talentId: 'sakura-miko',
        name: 'さくらみこ',
        color: '#FF9CB4',
        generation: 'gen0',
        streamCount: 1,
        liveMinutes: 45,
      },
    ],
  },
  play: Opened.play,
};

/** No airtime yet. */
export const Empty: Story = {
  args: { entries: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(ja.activity.airtime.summary));
    await expect(canvas.getByTestId('leaderboard-empty')).toBeVisible();
  },
};

/** English. */
export const English: Story = {
  args: {
    entries: buildAirtimeLeaderboard(HOLOLIVE_DATASET.talents, HOLOLIVE_DATASET.streams),
    labels: en.activity.airtime,
    locale: 'en',
  },
  play: Opened.play,
};

const { talents: ROSTER, streams: STREAMS } = HOLOLIVE_DATASET;
/** One stream of both on the shared channel, so it is in both rows. */
const SHARED_STREAM = {
  ...STREAMS[0],
  id: 'shared',
  hostId: 'fuwawa-abyssgard',
  participantIds: ['fuwawa-abyssgard', 'mococo-abyssgard'],
};

/** Two talents share a channel (#532): the note says their hours overlap. */
export const SharedChannel: Story = {
  args: {
    entries: buildAirtimeLeaderboard(localizeTalentNames(ROSTER, 'ja'), [
      ...STREAMS,
      SHARED_STREAM,
    ]),
    channelNote: sharedChannelNote(ja.activity.airtime.sharedChannel, ROSTER, 'ja'),
  },
  play: async (context) => {
    await Opened.play?.(context);
    const canvas = within(context.canvasElement);
    await expect(canvas.getByTestId('airtime-channel-note')).toHaveTextContent(
      'フワワ・アビスガードとモココ・アビスガードの配信時間には、2人の同じ配信が入っています。',
    );
    await expect(canvas.getByTestId('leaderboard-row-fuwawa-abyssgard')).toBeVisible();
    await expect(canvas.getByTestId('leaderboard-row-mococo-abyssgard')).toBeVisible();
  },
};

/** The same on a phone, in English. */
export const SharedChannelPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    entries: buildAirtimeLeaderboard(ROSTER, [...STREAMS, SHARED_STREAM]),
    channelNote: sharedChannelNote(en.activity.airtime.sharedChannel, ROSTER, 'en'),
    labels: en.activity.airtime,
    locale: 'en',
  },
  play: Opened.play,
};
