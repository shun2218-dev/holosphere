import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { MusicPagination } from './MusicPagination';

const meta = {
  title: 'Music/MusicPagination',
  component: MusicPagination,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      // The site's side margin on phones, so a story has the same room.
      <div className="px-5 py-8">
        <Story />
      </div>
    ),
  ],
  args: {
    lang: 'en',
    filter: {},
    page: 5,
    totalPages: 14,
    locale: 'en' as const,
  },
} satisfies Meta<typeof MusicPagination>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated mid-range page: window + ellipses, prev/next live, filter preserved. */
export const Default: Story = {
  args: { filter: { types: ['cover'] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Current page is a non-link with aria-current.
    const current = canvas.getByTestId('pagination-page-5');
    await expect(current).toHaveAttribute('aria-current', 'page');
    await expect(current.tagName).toBe('SPAN');
    // Neighbors + ends are links that keep the filter and add their page.
    await expect(canvas.getByTestId('pagination-page-4')).toHaveAttribute(
      'href',
      '/en/music?type=cover&page=4',
    );
    // Page 1 serializes bare — no `page=1` noise.
    await expect(canvas.getByTestId('pagination-page-1')).toHaveAttribute(
      'href',
      '/en/music?type=cover',
    );
    await expect(canvas.getByTestId('pagination-previous')).toHaveAttribute(
      'href',
      '/en/music?type=cover&page=4',
    );
    await expect(canvas.getByTestId('pagination-next')).toHaveAttribute(
      'href',
      '/en/music?type=cover&page=6',
    );
    await expect(canvas.getByTestId('pagination-status').textContent).toBe('Page 5 of 14');
  },
};

/** Empty: a single page renders nothing at all — no degenerate one-button pager. */
export const Empty: Story = {
  args: { page: 1, totalPages: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('music-pagination')).not.toBeInTheDocument();
  },
};

/** One caret, the current page at the very end of the row, and the row in the middle. */
async function expectOneCaret(canvasElement: HTMLElement, end: 'first' | 'last') {
  await expect(canvasElement.querySelectorAll('svg')).toHaveLength(1);
  const slots = [...canvasElement.querySelectorAll('li')];
  const [outer, other] = end === 'first' ? [slots[0], slots.at(-1)] : [slots.at(-1), slots[0]];
  await expect(outer?.querySelector('[aria-current="page"]')).not.toBeNull();
  await expect(other?.querySelector('svg')).not.toBeNull();
  const row = canvasElement.querySelector('ul')?.getBoundingClientRect();
  const left = slots[0].getBoundingClientRect().left - (row?.left ?? 0);
  const right = (row?.right ?? 0) - (slots.at(-1)?.getBoundingClientRect().right ?? 0);
  await expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
}

/** First page: no previous icon, and no gap where it would be (#639). */
export const FirstPage: Story = {
  args: { page: 1, totalPages: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('link', { name: 'Previous page' })).not.toBeInTheDocument();
    await expect(canvas.queryByText('Previous page')).not.toBeInTheDocument();
    await expectOneCaret(canvasElement, 'first');
    await expect(canvas.getByRole('link', { name: 'Next page' })).toHaveAttribute(
      'href',
      '/en/music?page=2',
    );
    // Short ranges list every page — no ellipsis.
    await expect(canvasElement.textContent).not.toContain('…');
  },
};

/** Last page: no next icon, and no gap where it would be (#639). */
export const LastPage: Story = {
  args: { page: 100, totalPages: 100 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('link', { name: 'Next page' })).not.toBeInTheDocument();
    await expect(canvas.queryByText('Next page')).not.toBeInTheDocument();
    await expectOneCaret(canvasElement, 'last');
    // Three numbers at the end, not two.
    await expect(canvas.getByTestId('pagination-page-98')).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: 'Previous page' })).toHaveAttribute(
      'href',
      '/en/music?page=99',
    );
  },
};

const japanese = { lang: 'ja', locale: 'ja', labels: ja.music.pagination } as const;

/** Japanese names and status line. */
export const Localized: Story = {
  args: { ...japanese, page: 5, totalPages: 100 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const previous = canvas.getByRole('link', { name: '前のページ' });
    await expect(previous).toHaveAttribute('href', '/ja/music?page=4');
    await expect(previous).toHaveAttribute('title', '前のページ');
    await expect(canvas.getByRole('link', { name: '次のページ' })).toBeVisible();
    await expect(canvas.getByTestId('pagination-status').textContent).toBe('5/100ページ');
  },
};

/** Every slot on one row, big enough to tap, and nothing past the edge. */
async function expectOneRow(canvasElement: HTMLElement) {
  const slots = [...canvasElement.querySelectorAll('li')].map((li) => li.getBoundingClientRect());
  await expect(new Set(slots.map((box) => Math.round(box.top + box.height / 2))).size).toBe(1);
  for (const link of canvasElement.querySelectorAll('a')) {
    const { width, height } = link.getBoundingClientRect();
    await expect(height).toBeGreaterThanOrEqual(44);
    const isIcon = link.querySelector('svg') !== null;
    await expect(width).toBeGreaterThanOrEqual(isIcon ? 44 : 24);
  }
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}

const viewports = {
  phone390: { name: '390px', styles: { width: '390px', height: '844px' }, type: 'mobile' },
  phone320: { name: '320px', styles: { width: '320px', height: '568px' }, type: 'mobile' },
} as const;

/** Three-digit pages at 390px: one row (#630). */
export const Phone: Story = {
  args: { ...japanese, page: 50, totalPages: 100 },
  parameters: { viewport: { options: viewports } },
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvasElement }) => expectOneRow(canvasElement),
};

/** The same at 320px: still one row, nothing past the edge. */
export const PhoneNarrow: Story = {
  ...Phone,
  globals: { viewport: { value: 'phone320' } },
};

/** The last page at 320px: three wide numbers and one row. */
export const PhoneNarrowLast: Story = {
  args: { ...japanese, page: 100, totalPages: 100 },
  parameters: { viewport: { options: viewports } },
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => expectOneRow(canvasElement),
};
