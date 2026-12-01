import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { FandomPulsePoint } from '@/domain/analytics';
import ja from '@/i18n/dictionaries/ja.json';

import { FandomPulse } from './FandomPulse';

/** One sweep's heartbeat point (likes/comments aren't plotted — only the view velocity). */
function point(capturedAt: string, viewsPerDay: number, contributors = 8): FandomPulsePoint {
  return { capturedAt, viewsPerDay, likesPerDay: null, commentsPerDay: null, contributors };
}

// Roughly two weeks of twice-daily sweeps — a living roster rhythm that rises into a
// weekend stream wave and eases off, never a flat line.
const POINTS: FandomPulsePoint[] = [
  point('2026-06-08T00:00:00Z', 110_000),
  point('2026-06-08T12:00:00Z', 124_000),
  point('2026-06-09T00:00:00Z', 138_000),
  point('2026-06-09T12:00:00Z', 132_000),
  point('2026-06-10T00:00:00Z', 151_000),
  point('2026-06-10T12:00:00Z', 167_000),
  point('2026-06-11T00:00:00Z', 159_000),
  point('2026-06-11T12:00:00Z', 144_000),
  point('2026-06-12T00:00:00Z', 178_000),
  point('2026-06-12T12:00:00Z', 192_000),
];

const meta = {
  title: 'Visualizations/FandomPulse',
  component: FandomPulse,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ padding: 24, maxWidth: 820 }}>
        <Story />
      </div>
    ),
  ],
  args: { points: POINTS, locale: 'en', computedAt: '2026-06-12T12:30:00Z' },
} satisfies Meta<typeof FandomPulse>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: the roster-wide heartbeat line + the twice-daily provenance. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('fandom-pulse-svg')).toBeInTheDocument();
    const caption = canvas.getByTestId('fandom-pulse-caption');
    await expect(caption).toHaveTextContent(/updated twice daily/i);
    // Honest framing — never a realtime / live counter.
    await expect(caption).not.toHaveTextContent(/real[- ]?time|right now|live/i);
    await expect(canvas.getByTestId('fandom-pulse-as-of')).toBeInTheDocument();
  },
};

/** Empty: no sweeps yet → the encouraging empty state, never a degenerate line. */
export const Empty: Story = {
  args: { points: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('fandom-pulse-empty')).toBeInTheDocument();
    await expect(canvas.queryByTestId('fandom-pulse-svg')).not.toBeInTheDocument();
  },
};

/** Edge: a single sweep has nothing to connect — the line needs ≥ 2 points. */
export const SinglePoint: Story = {
  args: { points: [point('2026-06-12T00:00:00Z', 140_000)], computedAt: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('fandom-pulse-empty')).toBeInTheDocument();
  },
};

/** Japanese locale — the "data as of" date renders via `Intl` for `ja`. */
export const Localized: Story = {
  args: { locale: 'ja', labels: ja.fandomPulse },
};
