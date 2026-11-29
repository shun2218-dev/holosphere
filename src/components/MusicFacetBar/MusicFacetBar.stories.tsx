import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { MusicFacetCounts } from '@/domain/video/music';
import ja from '@/i18n/dictionaries/ja.json';

import { MusicFacetBar } from './MusicFacetBar';

const COUNTS: MusicFacetCounts = {
  type: { cover: 3200, original: 950 },
  mode: { solo: 3600, collab: 550 },
  branch: { JP: 2800, DEV_IS: 220, EN: 800, ID: 330 },
  shortsOnly: 1200,
  shortsAdditional: 1200,
  karaokeAdditional: 480,
  bothAdditional: 0,
};

const meta = {
  title: 'Music/MusicFacetBar',
  component: MusicFacetBar,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-page p-8 text-white">
        <Story />
      </div>
    ),
  ],
  args: { lang: 'en', filter: {}, counts: COUNTS, locale: 'en' as const },
} satisfies Meta<typeof MusicFacetBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated default view: nothing selected, counts everywhere, +N deltas on the toggles. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Facet links carry no page param (page-reset rule) and toggle their value in.
    await expect(canvas.getByTestId('facet-type-cover')).toHaveAttribute(
      'href',
      '/en/music?type=cover',
    );
    await expect(canvas.getByTestId('facet-branch-dev_is')).toHaveAttribute(
      'href',
      '/en/music?branch=dev_is',
    );
    // The normally-hidden slices advertise their +N deltas.
    await expect(canvas.getByTestId('facet-shorts-include')).toHaveTextContent(
      'Include Shorts +1,200',
    );
    await expect(canvas.getByTestId('facet-karaoke')).toHaveTextContent(
      'Include karaoke lives +480',
    );
    // Nothing is selected, so there is nothing to clear.
    await expect(canvasElement.querySelectorAll('[aria-current="true"]').length).toBe(0);
    await expect(canvas.queryByTestId('facet-clear-all')).toBeNull();
  },
};

/**
 * Selected state: active chips carry aria-current + a check icon (never color
 * alone), clicking them again removes the facet, and other-dimension links keep
 * the selection while dropping any page.
 */
export const SelectedFilters: Story = {
  args: { filter: { type: 'cover', branch: 'JP', q: 'phony' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cover = canvas.getByTestId('facet-type-cover');
    await expect(cover).toHaveAttribute('aria-current', 'true');
    await expect(cover.querySelector('[data-testid="icon-check"]')).toBeInTheDocument();
    // Re-selecting the active chip removes that dimension (q + branch survive).
    await expect(cover).toHaveAttribute('href', '/en/music?q=phony&branch=jp');
    // Switching type keeps everything else.
    await expect(canvas.getByTestId('facet-type-original')).toHaveAttribute(
      'href',
      '/en/music?q=phony&type=original&branch=jp',
    );
    // Clear all drops the facets but keeps the search text.
    await expect(canvas.getByTestId('facet-clear-all')).toHaveAttribute(
      'href',
      '/en/music?q=phony',
    );
  },
};

/** Edge case: choices with no results are hidden, but a selected one can be removed. */
export const EdgeCaseZeroCounts: Story = {
  args: {
    filter: { type: 'cover' },
    counts: {
      type: { cover: 0, original: 0 },
      mode: { solo: 0, collab: 0 },
      branch: { JP: 0, DEV_IS: 0, EN: 0, ID: 0 },
      shortsOnly: 0,
      shortsAdditional: 0,
      karaokeAdditional: 0,
      bothAdditional: 0,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('facet-type-cover')).toHaveTextContent('Covers 0');
    await expect(canvas.getByTestId('facet-type-cover')).toHaveAttribute('href', '/en/music');
    await expect(canvas.queryByTestId('facet-type-original')).toBeNull();
    await expect(canvas.queryByTestId('facet-shorts-include')).toBeNull();
    // A group with nothing to choose leaves no empty list behind.
    await expect(canvas.queryByRole('list', { name: 'Branch' })).toBeNull();
  },
};

/** Karaoke Shorts need both choices, so one chip turns both on. */
export const OnlyKaraokeShortsHidden: Story = {
  args: {
    counts: {
      ...COUNTS,
      shortsOnly: 0,
      shortsAdditional: 0,
      karaokeAdditional: 0,
      bothAdditional: 1,
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('facet-both')).toHaveAttribute(
      'href',
      '/en/music?shorts=include&karaoke=1',
    );
  },
};

/** Nothing to choose, e.g. a search without results: no empty bar. */
export const Empty: Story = {
  args: { counts: EdgeCaseZeroCounts.args?.counts },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('music-facet-bar')).toBeNull();
  },
};

/** Japanese labels + ja number formatting. */
export const Localized: Story = {
  args: { lang: 'ja', locale: 'ja', labels: ja.music.facets, filter: { karaoke: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const karaoke = canvas.getByTestId('facet-karaoke');
    await expect(karaoke).toHaveTextContent('歌枠も ＋480');
    await expect(karaoke).toHaveAttribute('aria-current', 'true');
    // Toggling the active karaoke chip off returns to the bare catalog.
    await expect(karaoke).toHaveAttribute('href', '/ja/music');
    await expect(canvas.getByTestId('facet-clear-all')).toHaveTextContent('絞り込みを外す');
  },
};

/**
 * Talent-page scoping (#157): `basePath` roots every chip href at the talent's
 * own music page and `showBranch={false}` removes the branch group (noise on a
 * single-talent page). The URL grammar itself is unchanged.
 */
export const TalentScoped: Story = {
  args: { basePath: '/en/talents/sora/music', showBranch: false, filter: { mode: 'solo' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('facet-type-cover')).toHaveAttribute(
      'href',
      '/en/talents/sora/music?type=cover&mode=solo',
    );
    await expect(canvas.getByTestId('facet-clear-all')).toHaveAttribute(
      'href',
      '/en/talents/sora/music',
    );
    await expect(canvas.queryByTestId('facet-branch-jp')).not.toBeInTheDocument();
  },
};

/** An old `?branch=` link still filters here, without a chip: it can be cleared. */
export const HiddenBranchFilter: Story = {
  args: {
    basePath: '/en/talents/sora/music',
    showBranch: false,
    filter: { branch: 'JP', q: 'phony' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelectorAll('[aria-current="true"]').length).toBe(0);
    await expect(canvas.getByTestId('facet-clear-all')).toHaveAttribute(
      'href',
      '/en/talents/sora/music?q=phony',
    );
  },
};

/** The same when nothing matches, e.g. another branch: no chips, only the link. */
export const HiddenBranchWithoutResults: Story = {
  args: {
    ...HiddenBranchFilter.args,
    filter: { branch: 'EN', q: 'phony' },
    counts: EdgeCaseZeroCounts.args?.counts,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('list')).toBeNull();
    await expect(canvas.getByTestId('facet-clear-all')).toHaveAttribute(
      'href',
      '/en/talents/sora/music?q=phony',
    );
  },
};

/** A search and default values don't count as filters. */
export const SearchAndDefaultsOnly: Story = {
  args: { filter: { q: 'phony', shorts: 'exclude', karaoke: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('music-facet-bar')).toBeInTheDocument();
    await expect(canvas.queryByTestId('facet-clear-all')).toBeNull();
  },
};
