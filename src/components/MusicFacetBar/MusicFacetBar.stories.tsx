import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import type { MusicFacetCounts } from '@/domain/video/music';
import ja from '@/i18n/dictionaries/ja.json';

import { MusicFacetBar } from './MusicFacetBar';

const COUNTS: MusicFacetCounts = {
  format: { video: 2381, shorts: 1781, karaoke: 41 },
  type: { cover: 1539, original: 842 },
  mode: { solo: 1795, collab: 586 },
  branch: { JP: 1806, EN: 378, ID: 197 },
};

const NO_COUNTS: MusicFacetCounts = {
  format: { video: 0, shorts: 0, karaoke: 0 },
  type: { cover: 0, original: 0 },
  mode: { solo: 0, collab: 0 },
  branch: { JP: 0, EN: 0, ID: 0 },
};

const meta = {
  title: 'Music/MusicFacetBar',
  component: MusicFacetBar,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="p-4 lg:p-10">
        <Story />
      </div>
    ),
  ],
  args: { lang: 'en', filter: {}, counts: COUNTS, locale: 'en' as const },
} satisfies Meta<typeof MusicFacetBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first view: only regular videos are checked, and there is nothing to clear. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const href = (id: string) => canvas.getByTestId(`facet-${id}`).getAttribute('href');

    const checked = canvasElement.querySelectorAll('[aria-current="true"]');
    await expect([...checked].map((box) => box.getAttribute('data-testid'))).toEqual([
      'facet-format-video',
    ]);
    // Checking adds to what is checked; unchecking the last one leaves the group open.
    await expect(href('format-shorts')).toBe('/en/music?shorts=include');
    await expect(href('format-karaoke')).toBe('/en/music?karaoke=1');
    await expect(href('format-video')).toBe('/en/music?video=0');
    await expect(href('type-cover')).toBe('/en/music?type=cover');
    await expect(href('branch-en')).toBe('/en/music?branch=en');
    await expect(canvas.getByTestId('facet-format-shorts')).toHaveTextContent('Shorts 1,781');
    await expect(canvas.queryByTestId('facet-clear-all')).toBeNull();
  },
};

/** Several values in a group. A tick and hidden text say what is checked, not only colour. */
export const SelectedFilters: Story = {
  args: { filter: { formats: ['video', 'shorts'], branches: ['JP', 'EN'], q: 'phony' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const jp = canvas.getByTestId('facet-branch-jp');
    await expect(jp).toHaveAttribute('aria-current', 'true');
    await expect(jp.querySelector('[data-testid="icon-check"]')).toBeInTheDocument();
    await expect(jp).toHaveTextContent('Selected');
    // Unchecking takes out that value only.
    await expect(jp).toHaveAttribute('href', '/en/music?q=phony&shorts=include&branch=en');
    await expect(canvas.getByTestId('facet-format-video')).toHaveAttribute(
      'href',
      '/en/music?q=phony&shorts=only&branch=jp,en',
    );
    await expect(canvas.getByTestId('facet-branch-id')).toHaveAttribute(
      'href',
      '/en/music?q=phony&shorts=include&branch=jp,en,id',
    );
    await expect(canvas.getByTestId('facet-summary')).toHaveTextContent(
      'Regular videos, Shorts, JP, EN',
    );
    // Clear goes back to the first view but keeps the search text.
    await expect(canvas.getByTestId('facet-clear-all')).toHaveAttribute(
      'href',
      '/en/music?q=phony',
    );
  },
};

/** Nothing checked at all is every video, and can be cleared. */
export const NothingChecked: Story = {
  args: { filter: { formats: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelectorAll('[aria-current="true"]')).toHaveLength(0);
    await expect(canvas.getByTestId('facet-summary')).toHaveTextContent('All');
    await expect(canvas.getByTestId('facet-clear-all')).toHaveAttribute('href', '/en/music');
  },
};

/** Edge case: choices without videos are hidden, but a checked one can be taken out. */
export const EdgeCaseZeroCounts: Story = {
  args: { filter: { types: ['cover'] }, counts: NO_COUNTS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('facet-type-cover')).toHaveTextContent('Covers 0');
    await expect(canvas.getByTestId('facet-type-cover')).toHaveAttribute('href', '/en/music');
    await expect(canvas.queryByTestId('facet-type-original')).toBeNull();
    await expect(canvas.queryByTestId('facet-format-shorts')).toBeNull();
    // A group with nothing to choose leaves no name behind.
    await expect(canvas.queryByText('Branch')).toBeNull();
  },
};

/** Nothing to choose, e.g. a search without results: no empty filter. */
export const Empty: Story = {
  args: { counts: NO_COUNTS },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('music-facet-bar')).toBeNull();
  },
};

/** Japanese labels. */
export const Localized: Story = {
  args: {
    lang: 'ja',
    locale: 'ja',
    labels: ja.music.facets,
    filter: { formats: ['video', 'karaoke'] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const karaoke = canvas.getByTestId('facet-format-karaoke');
    await expect(karaoke).toHaveTextContent('歌枠 41');
    await expect(karaoke).toHaveAttribute('aria-current', 'true');
    await expect(karaoke).toHaveAttribute('href', '/ja/music');
    await expect(canvas.getByTestId('facet-summary')).toHaveTextContent('通常の動画、歌枠');
    await expect(canvas.getByTestId('facet-clear-all')).toHaveTextContent('絞り込みを外す');
  },
};

/** A search and the first view's values don't count as filters. */
export const SearchAndDefaultsOnly: Story = {
  args: { filter: { q: 'phony', formats: ['video'], types: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-facet-bar')).toBeInTheDocument();
    await expect(canvas.queryByTestId('facet-clear-all')).toBeNull();
  },
};

const PHONES = {
  phone390: { name: '390px', styles: { width: '390px', height: '844px' }, type: 'mobile' },
  phone320: { name: '320px', styles: { width: '320px', height: '568px' }, type: 'mobile' },
} as const;

const PHONE_ARGS = {
  lang: 'ja',
  locale: 'ja',
  labels: ja.music.facets,
  filter: { formats: ['video', 'shorts'], branches: ['JP', 'EN'] },
} as const;

/** On a phone the choices are behind a button, with what is checked beside it. */
export const Phone: Story = {
  parameters: { viewport: { options: PHONES } },
  globals: { viewport: { value: 'phone390' } },
  args: PHONE_ARGS,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('facet-summary')).toHaveTextContent(
      '通常の動画、Shorts、JP、EN',
    );
    await expect(canvas.getByTestId('facet-branch-jp')).not.toBeVisible();
  },
};

/** Opened, at the narrowest width: nothing runs past the edge. */
export const PhoneOpen: Story = {
  ...Phone,
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText('絞り込み'));
    await expect(canvas.getByTestId('facet-branch-jp')).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
