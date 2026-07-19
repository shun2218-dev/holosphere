import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { SongHubControls } from './SongHubControls';

const meta = {
  title: 'Music/SongHubControls',
  component: SongHubControls,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 720 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    lang: 'en',
    songKey: 'フォニイ',
    view: { sort: 'chrono' as const },
    counts: { shortsAdditional: 2, shortsOnly: 2, karaokeAdditional: 1 },
    locale: 'en' as const,
  },
} satisfies Meta<typeof SongHubControls>;

export default meta;
type Story = StoryObj<typeof meta>;

const KEY_PATH = '/en/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4';

/**
 * Default (chrono) view: the status sentence names the order, the chrono chip is
 * current, and every link is a plain URL — sort opt-in via `?sort=views`, the
 * toggles via the catalog's own `?shorts=`/`?karaoke=` parameters.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-hub-sort-status')).toHaveTextContent(
      'Shown in upload order',
    );
    const chrono = canvas.getByTestId('song-hub-sort-chrono');
    await expect(chrono).toHaveAttribute('aria-current', 'true');
    // The default sort serializes bare — no ?sort=chrono noise.
    await expect(chrono).toHaveAttribute('href', KEY_PATH);
    await expect(canvas.getByTestId('song-hub-sort-views')).toHaveAttribute(
      'href',
      `${KEY_PATH}?sort=views`,
    );
    await expect(canvas.getByTestId('song-hub-shorts-include')).toHaveTextContent(
      'Include Shorts (+2)',
    );
    await expect(canvas.getByTestId('song-hub-shorts-include')).toHaveAttribute(
      'href',
      `${KEY_PATH}?shorts=include`,
    );
    await expect(canvas.getByTestId('song-hub-karaoke')).toHaveAttribute(
      'href',
      `${KEY_PATH}?karaoke=1`,
    );
    // Chronology is the default, so no "back to" link is needed.
    await expect(canvas.queryByTestId('song-hub-back-to-chrono')).not.toBeInTheDocument();
  },
};

/**
 * Views sort active: the status says it is a lens (not a ranking) and the
 * "back to upload order" link is permanently visible; toggles keep the sort.
 */
export const ViewsSelected: Story = {
  args: { view: { sort: 'views' as const } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-hub-sort-status')).toHaveTextContent('not a ranking');
    await expect(canvas.getByTestId('song-hub-sort-views')).toHaveAttribute('aria-current', 'true');
    // The permanent way back to chronology (the default = the bare path).
    await expect(canvas.getByTestId('song-hub-back-to-chrono')).toHaveAttribute('href', KEY_PATH);
    // Toggling an extra keeps the active sort in the URL.
    await expect(canvas.getByTestId('song-hub-karaoke')).toHaveAttribute(
      'href',
      `${KEY_PATH}?sort=views&karaoke=1`,
    );
  },
};

/**
 * Edge: active toggles are removable (clicking a selected chip drops its param)
 * and zero-delta counts render as "+0" — honest, never hidden.
 */
export const TogglesActive: Story = {
  args: {
    view: { sort: 'chrono' as const, shorts: 'include' as const, karaoke: true },
    counts: { shortsAdditional: 0, shortsOnly: 0, karaokeAdditional: 0 },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const shorts = canvas.getByTestId('song-hub-shorts-include');
    await expect(shorts).toHaveAttribute('aria-current', 'true');
    // Re-selecting the active chip removes it — karaoke stays.
    await expect(shorts).toHaveAttribute('href', `${KEY_PATH}?karaoke=1`);
    await expect(canvas.getByTestId('song-hub-karaoke')).toHaveAttribute(
      'href',
      `${KEY_PATH}?shorts=include`,
    );
    // Switching shorts include → only replaces the value.
    await expect(canvas.getByTestId('song-hub-shorts-only')).toHaveAttribute(
      'href',
      `${KEY_PATH}?shorts=only&karaoke=1`,
    );
    await expect(shorts).toHaveTextContent('Include Shorts (+0)');
  },
};

/** Japanese locale: dictionary labels flow through. */
export const Localized: Story = {
  args: {
    lang: 'ja',
    locale: 'ja',
    labels: ja.music.songHub.controls,
    view: { sort: 'views' as const },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-hub-sort-status')).toHaveTextContent('再生数順で表示中');
    await expect(canvas.getByTestId('song-hub-back-to-chrono')).toHaveTextContent('投稿順に戻す');
    await expect(canvas.getByTestId('song-hub-sort-chrono')).toHaveTextContent('投稿順');
  },
};
