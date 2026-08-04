import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { buildGrowthSeries, type GrowthSample } from '@/domain/talent/growth';

import { GrowthChartCanvas } from './GrowthChartCanvas';

// --- Realistic mock data ----------------------------------------------------
// The production `video_stats_history` table is empty until the YouTube metrics
// sweep runs, so the stories synthesize their own samples and feed them through the
// real `buildGrowthSeries` — proving both the builder pipeline and the Recharts UI
// against structurally-sound data.

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 4, 1); // 2026-05-01

const iso = (dayOffset: number, hour = 6): string =>
  new Date(START + dayOffset * DAY_MS + hour * 3_600_000).toISOString();

/** A plateauing view curve: fast early growth that tapers — typical of a VOD. */
const viewsAt = (base: number, dailyPeak: number, day: number, debutDay: number): number => {
  const age = Math.max(0, day - debutDay);
  // base + an asymptotic climb (1 − e^-age/τ) scaled to dailyPeak·age.
  const taper = 1 - Math.exp(-age / 9);
  return Math.round(base + dailyPeak * age * (0.55 + 0.45 * taper));
};

/** Three videos debuting on different days, captured daily for ~5 weeks. */
function rosterSamples(): GrowthSample[] {
  const videos = [
    { id: 'vod-a', base: 180_000, peak: 9_000, debut: 0 },
    { id: 'vod-b', base: 120_000, peak: 6_500, debut: 6 },
    { id: 'vod-c', base: 90_000, peak: 4_200, debut: 13 },
  ];
  const samples: GrowthSample[] = [];
  for (let day = 0; day <= 34; day += 1) {
    for (const v of videos) {
      if (day < v.debut) continue;
      const views = viewsAt(v.base, v.peak, day, v.debut);
      samples.push({
        videoId: v.id,
        capturedAt: iso(day),
        viewCount: views,
        likeCount: Math.round(views * 0.042),
        commentCount: Math.round(views * 0.0045),
      });
    }
  }
  return samples;
}

/** One video whose likes are hidden for the first week, then revealed — to show the
 *  line breaking over a genuine gap (null), never reading as 0. */
function gappySamples(): GrowthSample[] {
  const samples: GrowthSample[] = [];
  for (let day = 0; day <= 20; day += 1) {
    const views = viewsAt(60_000, 2_800, day, 0);
    samples.push({
      videoId: 'solo',
      capturedAt: iso(day),
      viewCount: views,
      likeCount: day < 7 ? null : Math.round(views * 0.05), // hidden for a week
      commentCount: Math.round(views * 0.006),
    });
  }
  return samples;
}

const rosterSeries = buildGrowthSeries(rosterSamples());
const gappySeries = buildGrowthSeries(gappySamples());

const meta = {
  title: 'Visualizations/GrowthChartCanvas',
  component: GrowthChartCanvas,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div
        style={{
          color: '#e5e7eb',
          background: '#0b0b14',
          padding: 24,
          width: 820,
          maxWidth: '100%',
        }}
      >
        <Story />
      </div>
    ),
  ],
  args: { series: rosterSeries, locale: 'en' },
} satisfies Meta<typeof GrowthChartCanvas>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('growth-chart-canvas')).toBeInTheDocument();
    // All three series are plotted by default.
    await expect(canvas.getByTestId('growth-series-views')).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByTestId('growth-series-likes')).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByTestId('growth-series-comments')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // The accessible table fallback carries one row per point.
    await expect(canvas.getByText('Tracked totals and view velocity by date')).toBeInTheDocument();
    await expect(canvas.getByTestId('growth-summary')).toBeInTheDocument();
  },
};

export const ToggleSeries: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const likes = canvas.getByTestId('growth-series-likes');
    await userEvent.click(likes);
    await expect(likes).toHaveAttribute('aria-pressed', 'false');
    // Re-enable so the story's resting state is the full chart.
    await userEvent.click(likes);
    await expect(likes).toHaveAttribute('aria-pressed', 'true');
  },
};

export const VelocityMode: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('growth-mode-velocity'));
    await expect(canvas.getByTestId('growth-mode-velocity')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Velocity mode hides the per-series chips and explains its averaging window.
    await expect(canvas.getByTestId('growth-velocity-note')).toBeInTheDocument();
    await expect(canvas.queryByTestId('growth-series-views')).not.toBeInTheDocument();
  },
};

export const GappyHiddenLikes: Story = {
  args: { series: gappySeries },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('growth-chart-canvas')).toBeInTheDocument();
    // The early hidden-likes days render as "—" in the table, never 0.
    const table = canvas.getByRole('table');
    await expect(within(table).getAllByText('—').length).toBeGreaterThan(0);
  },
};
