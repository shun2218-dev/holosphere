import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { TALENTS } from '@/data/hololive';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { CollabEgo } from './CollabEgo';
import { egoFixture, SUISEI_PARTNERS } from './ego-fixture';

const meta = {
  title: 'Visualizations/CollabEgo',
  component: CollabEgo,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: {
    ...egoFixture(TALENTS, 'hoshimachi-suisei', SUISEI_PARTNERS),
    labels: ja.collabView.ego,
    locale: 'ja',
  },
} satisfies Meta<typeof CollabEgo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No part of the page is wider than the screen. */
const fitsTheScreen = async () => {
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
};

/** Suisei in the middle, her eight around her: the map, the numbers and the list. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-ego-name')).toHaveTextContent('星街すいせい');
    // The partner with the most shared streams is the nearest to the middle.
    const middle = canvas.getByTestId('collab-ego-centre').getBoundingClientRect();
    const distance = (id: string) => {
      const box = canvas.getByTestId(`collab-ego-partner-${id}`).getBoundingClientRect();
      return Math.hypot(
        box.x + box.width / 2 - (middle.x + middle.width / 2),
        box.y + box.height / 2 - (middle.y + middle.height / 2),
      );
    };
    await expect(distance('miko')).toBeLessThan(distance('nekomata-okayu'));
    // A partner on the map puts them in the middle; a row goes to their page.
    await expect(canvas.getByTestId('collab-ego-partner-miko')).toHaveAttribute(
      'href',
      '/ja/talents?view=collab&talent=miko',
    );
    await expect(canvas.getByTestId('collab-ego-row-miko')).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
    await fitsTheScreen();
  },
};

/** On a phone: name first, then the map, then five rows and 「8人すべて」. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = within(canvas.getByTestId('collab-ego-partners'));
    await expect(rows.getByTestId('collab-ego-row-noel')).toBeVisible();
    await expect(rows.getByTestId('collab-ego-row-watame')).not.toBeVisible();
    await userEvent.click(canvas.getByText('8人すべて'));
    const more = within(canvas.getByTestId('collab-ego-more'));
    await expect(more.getByTestId('collab-ego-more-row-watame')).toBeVisible();
    await fitsTheScreen();
  },
};

/** The widest phone the site is checked at. */
export const PhoneWide: Story = {
  globals: { viewport: { value: 'mobile2' } },
  play: fitsTheScreen,
};

/** Nobody found who streamed with them: the map has only them, and the page says so. */
export const NoPartners: Story = {
  args: egoFixture(TALENTS, 'hoshimachi-suisei', [], 'ja', {
    guestAppearances: 0,
    hostedStreams: 12,
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-ego-none')).toHaveTextContent('星街すいせい');
    await expect(canvas.queryByTestId('collab-ego-partners')).not.toBeInTheDocument();
    await expect(canvas.getByTestId('collab-ego-talent-page')).toBeInTheDocument();
  },
};

/** One partner, one ring. */
export const OnePartner: Story = {
  args: egoFixture(TALENTS, 'hoshimachi-suisei', [['miko', 1]]),
};

/** The longest names on the map and in the heading. */
export const LongNames: Story = {
  args: egoFixture(TALENTS, 'laplus', [
    ['takane-lui', 512],
    ['hakui-koyori', 498],
    ['sakamata-chloe', 470],
    ['kazama-iroha', 430],
    ['aki-rosenthal', 120],
    ['hakos-baelz', 40],
    ['ceres-fauna', 33],
    ['ouro-kronii', 25],
  ]),
  play: fitsTheScreen,
};

/** The same on the narrowest phone. */
export const LongNamesPhone: Story = {
  ...LongNames,
  globals: { viewport: { value: 'mobile1' } },
};

/** In English. */
export const English: Story = {
  args: {
    ...egoFixture(TALENTS, 'hoshimachi-suisei', SUISEI_PARTNERS, 'en'),
    labels: en.collabView.ego,
    locale: 'en',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-ego-name')).toHaveTextContent('Hoshimachi Suisei');
    await expect(canvas.getByTestId('collab-ego-partner-miko')).toHaveAttribute(
      'href',
      '/en/talents?view=collab&talent=miko',
    );
  },
};
