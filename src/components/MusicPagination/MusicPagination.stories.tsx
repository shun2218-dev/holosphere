import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { MusicPagination } from './MusicPagination';

const meta = {
  title: 'Music/MusicPagination',
  component: MusicPagination,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
  args: {
    lang: 'en',
    filter: {},
    page: 5,
    totalPages: 14,
    totalCount: 322,
    locale: 'en' as const,
  },
} satisfies Meta<typeof MusicPagination>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated mid-range page: window + ellipses, prev/next live, filter preserved. */
export const Default: Story = {
  args: { filter: { type: 'cover' } },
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
    await expect(canvas.getByTestId('pagination-status')).toHaveTextContent(
      'Page 5 of 14 · 322 songs',
    );
  },
};

/** Empty: a single page renders nothing at all — no degenerate one-button pager. */
export const Empty: Story = {
  args: { page: 1, totalPages: 1, totalCount: 12 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('music-pagination')).not.toBeInTheDocument();
  },
};

/** Edge cases: the first page disables Previous; the last page disables Next. */
export const EdgeCaseEnds: Story = {
  args: { page: 1, totalPages: 3, totalCount: 60 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Previous is a disabled span, not a link.
    await expect(canvas.queryByTestId('pagination-previous')).not.toBeInTheDocument();
    await expect(canvas.getByTestId('pagination-next')).toHaveAttribute('href', '/en/music?page=2');
    // Short ranges list every page — no ellipsis.
    await expect(canvasElement.textContent).not.toContain('…');
  },
};

/** Japanese labels + status template. */
export const Localized: Story = {
  args: { lang: 'ja', locale: 'ja', labels: ja.music.pagination, page: 2, totalPages: 4 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pagination-previous')).toHaveTextContent('前へ');
    await expect(canvas.getByTestId('pagination-previous')).toHaveAttribute('href', '/ja/music');
    await expect(canvas.getByTestId('pagination-status')).toHaveTextContent(
      '全4ページ中 2ページ目 · 322曲',
    );
  },
};

/** Talent-page scoping (#157): page hrefs stay on the scoped base path. */
export const TalentScoped: Story = {
  args: { basePath: '/en/talents/sora/music', page: 2, totalPages: 3, totalCount: 60 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('pagination-previous')).toHaveAttribute(
      'href',
      '/en/talents/sora/music',
    );
    await expect(canvas.getByTestId('pagination-next')).toHaveAttribute(
      'href',
      '/en/talents/sora/music?page=3',
    );
  },
};
