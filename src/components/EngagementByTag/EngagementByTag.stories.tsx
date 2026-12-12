import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { EngagementByTag } from './EngagementByTag';

// Samples: the list is empty without view, like and comment counts.
const tags = [
  { tag: 'Crystar', medianDensity: 0.26, sampleSize: 11 },
  { tag: 'Ace Attorney Investigations 2', medianDensity: 0.254, sampleSize: 14 },
  { tag: 'スーパーチャット読み', medianDensity: 0.25, sampleSize: 5 },
  { tag: 'AC/DC 100%?#', medianDensity: 0.242, sampleSize: 1 },
];

const meta = {
  title: 'Visualizations/EngagementByTag',
  component: EngagementByTag,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="p-5">
        <Story />
      </div>
    ),
  ],
  args: {
    tags,
    minSampleSize: 5,
    computedAt: '2026-10-25T12:00:00.000Z',
    locale: 'ja',
    labels: ja.engagementByTag,
  },
} satisfies Meta<typeof EngagementByTag>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every link fits in the list, is at least 44px each way, and overlaps no other. */
const checkLinks = async (canvasElement: HTMLElement) => {
  const list = within(canvasElement).getByTestId('engagement-tags');
  const edge = list.getBoundingClientRect();
  const boxes = within(list)
    .getAllByRole('link')
    .map((link) => link.getBoundingClientRect());
  for (const [index, box] of boxes.entries()) {
    await expect(box.width).toBeGreaterThanOrEqual(44);
    await expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(box.right).toBeLessThanOrEqual(edge.right + 0.5);
    for (const other of boxes.slice(index + 1)) {
      const apart = box.right <= other.left || box.bottom <= other.top + 0.5;
      await expect(apart || other.bottom <= box.top).toBe(true);
    }
  }
  await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
};

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading')).toHaveTextContent('反応の割合が高い4のタグ');
    await expect(canvas.getByTestId('engagement-tag-AC/DC 100%?#')).toHaveAttribute(
      'href',
      '/ja/tags/AC%2FDC%20100~25%3F%23',
    );
    await expect(canvas.getByTestId('engagement-notes')).toHaveTextContent(
      'タレント名だと分かっているタグは除いています。',
    );
    await checkLinks(canvasElement);
  },
};

export const English: Story = {
  args: { locale: 'en', labels: en.engagementByTag },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId('engagement-tag-AC/DC 100%?#'),
    ).toHaveTextContent('24.2%, 1 stream');
    await expect(within(canvasElement).getByTestId('engagement-notes')).toHaveTextContent(
      "Tags known to be talents' names aren't included.",
    );
    await checkLinks(canvasElement);
  },
};

/** 280px is a 320px screen without its margins. */
export const LongNames: Story = {
  args: {
    tags: [
      { tag: 'Story of Seasons Friends of Mineral Town', medianDensity: 0.211, sampleSize: 11 },
      { tag: 'W'.repeat(60), medianDensity: 0.2, sampleSize: 12_345 },
      { tag: '長い名前のゲーム'.repeat(6), medianDensity: 0.1, sampleSize: 7 },
      { tag: 'I', medianDensity: 0, sampleSize: 5 },
    ],
  },
  decorators: [
    (Story) => (
      <div style={{ width: 280 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => checkLinks(canvasElement),
};

export const OneTag: Story = {
  args: { tags: tags.slice(0, 1), locale: 'en', labels: en.engagementByTag },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading')).toHaveTextContent(
      'The tag with the highest response rate',
    );
  },
};

/**
 * Counted at 00:30 on 1 January in Japan, still New Year's Eve in UTC: the date is
 * the one in Japan, like every other date on the site (#309).
 */
export const CountedJustAfterMidnightInJapan: Story = {
  args: { computedAt: '2026-12-31T15:30:00.000Z' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('engagement-notes')).toHaveTextContent(
      '2027年1月1日',
    );
  },
};

export const Empty: Story = {
  args: { tags: [], minSampleSize: 0, computedAt: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('engagement-empty')).toBeInTheDocument();
    await expect(canvas.queryByRole('list')).toBeNull();
    await expect(canvas.queryByTestId('engagement-notes')).toBeNull();
  },
};
