import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildCollabShare } from '@/domain/collab/collab-share';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { CollabShare } from './CollabShare';

/** Ten years with the given shares (in %), 100 streams each, the last up to 3 December. */
const yearsOf = (percents: number[]) =>
  buildCollabShare(
    percents.flatMap((percent, index) => {
      const year = 2017 + index;
      const last = index === percents.length - 1;
      return Array.from({ length: 100 }, (_, i) => ({
        startedAt: last && i === 0 ? `${year}-12-03T03:00:00Z` : `${year}-06-01T00:00:00Z`,
        kind: i < percent ? ('collab' as const) : ('solo' as const),
      }));
    }),
  );

const meta = {
  title: 'Visualizations/CollabShare',
  component: CollabShare,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="px-5 py-6 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: {
    share: yearsOf([8, 14, 22, 27, 30, 33, 29, 28, 30, 31]),
    labels: ja.collabView.share,
    locale: 'ja',
  },
} satisfies Meta<typeof CollabShare>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Ten years, the newest in the accent colour. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-share-headline')).toHaveTextContent(
      '2026年は、配信の 31% がほかの人と一緒の配信',
    );
    await expect(canvas.getAllByRole('listitem')).toHaveLength(10);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** On a phone: only the first and last years are written under the bars. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: Populated.play,
};

/** The sample data. */
export const SampleData: Story = {
  args: { share: buildCollabShare(HOLOLIVE_DATASET.streams) },
};

/** One year only. */
export const OneYear: Story = {
  args: { share: yearsOf([40]) },
};

/** A year with no collabs: no bar at all, never a sliver that reads as some. */
export const YearWithNone: Story = {
  args: { share: yearsOf([0, 10, 0, 20]) },
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement)
      .getByTestId('collab-share-2017')
      .querySelector('span > span') as HTMLElement;
    await expect(bar.getBoundingClientRect().height).toBe(0);
  },
};

/** In English. */
export const English: Story = {
  args: { labels: en.collabView.share, locale: 'en' },
};

/** No streams at all. */
export const Empty: Story = {
  args: { share: buildCollabShare([]) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('collab-share-empty')).toBeInTheDocument();
  },
};
