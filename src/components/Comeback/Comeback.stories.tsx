import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { Comeback, type ComebackRow } from './Comeback';

// Older, dormant streams climbing again. Each spark tells its own story: long flat
// (the dormant pace) then a sharp climb (the resurgence). Ages span years → months,
// and surge multiples exercise both the whole-number (60×) and one-decimal (3.4×) copy.
const ROWS: ComebackRow[] = [
  {
    rank: 1,
    videoId: 'karaoke21',
    talentId: 'pekora',
    talentName: 'Usada Pekora',
    talentColor: '#5fd0ff',
    title: '2021 karaoke, somehow trending again',
    viewsPerDay: 6_000,
    surgeRatio: 60.4, // → "60×" (whole number for big surges)
    ageDays: 885, // ~2.4 years
    spark: [1_000_000, 1_000_010, 1_000_030, 1_001_200, 1_004_020],
  },
  {
    rank: 2,
    videoId: 'oldcollab',
    talentId: 'marine',
    talentName: 'Houshou Marine',
    talentColor: '#ff5f8c',
    title: 'a forgotten collab back in the feed',
    viewsPerDay: 2_400,
    surgeRatio: 3.4, // → "3.4×" (one decimal for modest surges)
    ageDays: 400, // ~1.1 years
    spark: [500_000, 500_050, 501_000, 502_400],
  },
  {
    rank: 3,
    videoId: 'memeclip',
    talentId: 'tiny',
    talentName: 'Tiny Oshi',
    talentColor: '#ff5fa2',
    title: 'an old clip a meme dragged back up',
    viewsPerDay: 1_500,
    surgeRatio: 12,
    ageDays: 220, // ~7 months
    // A null reading is a gap, never a 0.
    spark: [80_000, null, 80_400, 82_900],
  },
];

const meta = {
  title: 'Visualizations/Comeback',
  component: Comeback,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24, maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
  args: { rows: ROWS, locale: 'en', computedAt: '2026-06-17T05:30:00Z' },
} satisfies Meta<typeof Comeback>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: ranked resurgences with surge multiples, ages, and "trending again" copy. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const links = canvas.getAllByTestId(/^comeback-link-/);
    await expect(links[0]).toHaveAttribute('href', expect.stringContaining('karaoke21'));
    await expect(canvas.getByText(/60× its usual pace/)).toBeInTheDocument();
    await expect(canvas.getByText(/3\.4× its usual pace/)).toBeInTheDocument();
    await expect(canvas.getByText(/first aired 2 years ago/)).toBeInTheDocument();
    // Honest framing — never a live counter.
    await expect(canvas.getAllByText('↻ trending again over the last 24h').length).toBe(
      ROWS.length,
    );
    await expect(canvas.getByTestId('comeback-as-of')).toBeInTheDocument();
  },
};

/** Empty: nothing has resurfaced yet → the encouraging empty state. */
export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('comeback-empty')).toBeInTheDocument();
  },
};

/**
 * Edge: a single-point series (no drawable sparkline) and a recent age that renders in
 * days/months rather than years — proving the relative-age phrasing coarsens correctly.
 */
export const EdgeCases: Story = {
  args: {
    computedAt: null,
    rows: [
      {
        rank: 1,
        videoId: 'lonepoint',
        talentId: 'pekora',
        talentName: 'Usada Pekora',
        talentColor: '#5fd0ff',
        title: 'resurfacing, but only one reading so far',
        viewsPerDay: 1_500,
        surgeRatio: 30,
        ageDays: 60, // ~2 months
        spark: [800_000], // < 2 known points → sparkline omitted
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('comeback-row-lonepoint')).toBeInTheDocument();
    await expect(canvas.queryByTestId('comeback-spark-lonepoint')).not.toBeInTheDocument();
    await expect(canvas.getByText(/first aired 2 months ago/)).toBeInTheDocument();
  },
};

/** Japanese locale — counts, surge multiples and the relative age render via `Intl` for `ja`. */
export const Localized: Story = {
  args: { locale: 'ja' },
};
