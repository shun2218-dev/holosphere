import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { NowRising, type NowRisingRow } from './NowRising';

// A truthful-by-construction roster: a tiny oshi's genuine breakout outranks a
// megastar's routine day, because the board is baseline-relative (no-shaming),
// not raw size. Counts/series are plausible YouTube magnitudes.
const ROWS: NowRisingRow[] = [
  {
    rank: 1,
    videoId: 'small1',
    talentId: 'tiny',
    talentName: 'Tiny Oshi',
    talentColor: '#ff5fa2',
    title: 'first karaoke in months — and it took off',
    viewsPerDay: 520,
    spark: [80, 140, 240, 410, 680],
  },
  {
    rank: 2,
    videoId: 'big1',
    talentId: 'mega',
    talentName: 'Mega Oshi',
    talentColor: '#5f8cff',
    title: 'just another routine zatsudan',
    viewsPerDay: 18_000,
    spark: [902_000, 908_000, 915_000, 924_000],
  },
  {
    rank: 3,
    videoId: 'gap1',
    talentId: 'pekora',
    talentName: 'Usada Pekora',
    talentColor: '#5fd0ff',
    title: 'totsumachi marathon (a sweep was missed mid-run)',
    viewsPerDay: 9_400,
    // A null reading is a gap, never a 0 — the line breaks across it.
    spark: [210_000, null, 226_000, 240_000],
  },
];

const meta = {
  title: 'Visualizations/NowRising',
  component: NowRising,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24, maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
  args: { rows: ROWS, locale: 'en', computedAt: '2026-06-17T05:30:00Z' },
} satisfies Meta<typeof NowRising>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: a tiny oshi tops a megastar (baseline-relative), with provenance. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const links = canvas.getAllByTestId(/^now-rising-link-/);
    await expect(links.length).toBe(3);
    // No-shaming: the 520-views/day breakout outranks the 18K-views/day routine day.
    await expect(links[0]).toHaveAttribute('href', expect.stringContaining('small1'));
    await expect(links[1]).toHaveAttribute('href', expect.stringContaining('big1'));
    await expect(canvas.getByTestId('now-rising-footnote')).toBeInTheDocument();
    await expect(canvas.getByTestId('now-rising-as-of')).toBeInTheDocument();
    // "rising" is marked with an SVG caret per row, not a ▲ in the label string (#234).
    await expect(canvasElement.querySelectorAll('[data-testid="icon-caret-up"]').length).toBe(3);
  },
};

/** Empty: nothing is taking off yet — the encouraging empty state, no degenerate list. */
export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('now-rising-empty')).toBeInTheDocument();
  },
};

/**
 * Edge cases: a single-point series (no drawable sparkline — the rate text carries the
 * signal alone) and a very long title that must truncate without breaking the row.
 */
export const EdgeCases: Story = {
  args: {
    computedAt: null,
    rows: [
      {
        rank: 1,
        videoId: 'lone1',
        talentId: 'marine',
        talentName: 'Houshou Marine',
        talentColor: '#ff5f8c',
        title: 'brand-new upload with only one reading so far',
        viewsPerDay: 1_200,
        spark: [5_000], // < 2 known points → sparkline omitted
      },
      {
        rank: 2,
        videoId: 'long1',
        talentId: 'tiny',
        talentName: 'Tiny Oshi',
        talentColor: '#ff5fa2',
        title:
          'an absurdly long stream title that goes on and on to prove the row truncates gracefully instead of wrapping into chaos and shoving the sparkline off-screen',
        viewsPerDay: 340,
        spark: [120, 180, 250],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The single-point row renders, but its sparkline is omitted.
    await expect(canvas.getByTestId('now-rising-row-lone1')).toBeInTheDocument();
    await expect(canvas.queryByTestId('now-rising-spark-lone1')).not.toBeInTheDocument();
    // The multi-point row does draw one.
    await expect(canvas.getByTestId('now-rising-spark-long1')).toBeInTheDocument();
    // computedAt=null → no provenance line.
    await expect(canvas.queryByTestId('now-rising-as-of')).not.toBeInTheDocument();
  },
};

/** Japanese locale — compact counts and the date format follow `Intl` for `ja`. */
export const Localized: Story = {
  args: { locale: 'ja' },
};
