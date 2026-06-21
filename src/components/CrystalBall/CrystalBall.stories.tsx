import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { CrystalBall, type CrystalBallRow } from './CrystalBall';

// Three streams at different distances from their next milestone, so the ETA copy
// exercises all three coarsening units: days (near), weeks (mid), months (far).
// Every ETA is a *range* — the v1.10 honesty gate forbids a single exact date.
const ROWS: CrystalBallRow[] = [
  {
    videoId: 'cusp1m',
    talentId: 'pekora',
    talentName: 'Usada Pekora',
    talentColor: '#5fd0ff',
    title: 'almost a million — the cover that nearly got there',
    currentViews: 990_000,
    targetMilestone: 1_000_000,
    progress: 0.99,
    viewsPerDay: 5_000,
    etaDaysSoonest: 1,
    etaDaysLatest: 3, // near → days
  },
  {
    videoId: 'road5m',
    talentId: 'marine',
    talentName: 'Houshou Marine',
    talentColor: '#ff5f8c',
    title: 'climbing to five million',
    currentViews: 4_200_000,
    targetMilestone: 5_000_000,
    progress: 0.84,
    viewsPerDay: 30_000,
    etaDaysSoonest: 21,
    etaDaysLatest: 40, // mid → weeks
  },
  {
    videoId: 'road10m',
    talentId: 'pekora',
    talentName: 'Usada Pekora',
    talentColor: '#5fd0ff',
    title: 'the long road to ten million',
    currentViews: 8_500_000,
    targetMilestone: 10_000_000,
    progress: 0.85,
    viewsPerDay: 12_000,
    etaDaysSoonest: 95,
    etaDaysLatest: 140, // far → months
  },
];

const meta = {
  title: 'Visualizations/CrystalBall',
  component: CrystalBall,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24, maxWidth: 640 }}>
        <Story />
      </div>
    ),
  ],
  args: { rows: ROWS, locale: 'en', computedAt: '2026-06-21T05:30:00Z' },
} satisfies Meta<typeof CrystalBall>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: rings + "Road to …" goals + ranged ETAs in days / weeks / months. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The honesty gate: every ETA is a two-ended band with "≈", never an exact date.
    await expect(canvas.getByTestId('crystal-eta-cusp1m')).toHaveTextContent('T‑minus ≈ 1–3 days');
    await expect(canvas.getByTestId('crystal-eta-road5m')).toHaveTextContent('T‑minus ≈ 3–6 weeks');
    await expect(canvas.getByTestId('crystal-eta-road10m')).toHaveTextContent(
      'T‑minus ≈ 3–5 months',
    );
    await expect(canvas.getByText('Road to 1M')).toBeInTheDocument();
    await expect(canvas.getByTestId('crystal-ball-as-of')).toBeInTheDocument();
    // Never a "right now" / live-ticking frame.
    await expect(canvas.queryByText(/right now/i)).not.toBeInTheDocument();
  },
};

/** Empty: no stream is on a confident path yet → the encouraging empty state. */
export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('crystal-ball-empty')).toBeInTheDocument();
  },
};

/**
 * Edge: a single stream right on the cusp (99%), with a same-unit band that floors to
 * a single value ("≈ 1 day") rather than a "0" — the lower bound is clamped to ≥ 1.
 */
export const OnTheCusp: Story = {
  args: {
    computedAt: null,
    rows: [
      {
        videoId: 'imminent',
        talentId: 'tiny',
        talentName: 'Tiny Oshi',
        talentColor: '#ff5fa2',
        title: 'hours away from its first 100K',
        currentViews: 99_400,
        targetMilestone: 100_000,
        progress: 0.994,
        viewsPerDay: 1_800,
        etaDaysSoonest: 0, // floored to ≥ 1 day in the copy, never "0"
        etaDaysLatest: 1,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Soonest=0 must not surface as "0 days"; it floors to a single "1 day".
    await expect(canvas.getByTestId('crystal-eta-imminent')).toHaveTextContent('T‑minus ≈ 1 days');
    await expect(canvas.getByTestId('crystal-ring-imminent')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('99%'),
    );
    await expect(canvas.queryByTestId('crystal-ball-as-of')).not.toBeInTheDocument();
  },
};

/** Japanese locale — compact view counts ("100万") and the date format follow `Intl`. */
export const Localized: Story = {
  args: { locale: 'ja' },
};
