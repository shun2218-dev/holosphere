import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import type { DevotionTrend } from '@/domain/talent/devotion';

import { DevotionMeter } from './DevotionMeter';

// A warming densities trend (likes/views climbing across recent sweeps).
const UP_TREND: DevotionTrend = { values: [0.038, 0.045, 0.052, 0.061, 0.07], direction: 'up' };

const meta = {
  title: 'Visualizations/DevotionMeter',
  component: DevotionMeter,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ padding: 24, maxWidth: 720 }}>
        <Story />
      </div>
    ),
  ],
  // Per-talent aggregate: both ratios present, a warming trend, and full provenance.
  args: {
    warmth: 0.05,
    conversation: 0.012,
    warmthSampleSize: 40,
    conversationSampleSize: 38,
    videoCount: 42,
    trend: UP_TREND,
    computedAt: '2026-06-18T05:30:00Z',
    variant: 'full',
    locale: 'en',
  },
} satisfies Meta<typeof DevotionMeter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: both textures, the warming trend, and "across N uploads" provenance. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('devotion-warmth')).toHaveTextContent('5%');
    await expect(canvas.getByTestId('devotion-conversation')).toHaveTextContent('1.2%');
    await expect(canvas.getByTestId('devotion-trend-svg')).toBeInTheDocument();
    await expect(canvas.getByText('warming')).toBeInTheDocument();
    // The direction is an SVG caret next to the word, not a ▲/▽ text glyph (#234).
    await expect(
      canvas.getByTestId('devotion-trend').querySelector('[data-testid="icon-caret-up"]'),
    ).toBeInTheDocument();
    await expect(canvas.getByTestId('devotion-meter')).toHaveTextContent('across 42 uploads');
  },
};

/** Empty: both counts hidden/absent → the encouraging empty state (never a fake 0%). */
export const Empty: Story = {
  args: { warmth: null, conversation: null, trend: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('devotion-empty')).toBeInTheDocument();
    await expect(canvas.queryByText('0%')).not.toBeInTheDocument();
  },
};

/** Edge: likes are hidden on these uploads — a "hidden" note, never a fabricated 0%. */
export const HiddenLikes: Story = {
  args: { warmth: null, conversation: 0.012, trend: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('devotion-warmth-hidden')).toBeInTheDocument();
    await expect(canvas.getByTestId('devotion-conversation')).toHaveTextContent('1.2%');
    await expect(canvas.queryByText('0%')).not.toBeInTheDocument();
  },
};

/** Edge: comments are turned off — the conversation tile shows a note, not 0%. */
export const HiddenComments: Story = {
  args: { warmth: 0.05, conversation: null, trend: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('devotion-conversation-hidden')).toBeInTheDocument();
    await expect(canvas.getByTestId('devotion-warmth')).toHaveTextContent('5%');
  },
};

/** Edge: a *genuine* zero ratio renders as 0% — distinct from a hidden null. */
export const RealZeroWarmth: Story = {
  args: { warmth: 0, conversation: 0.012, trend: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('devotion-warmth')).toHaveTextContent('0%');
    await expect(canvas.queryByTestId('devotion-warmth-hidden')).not.toBeInTheDocument();
  },
};

/** Compact per-video variant: a caption, denser, no trend or provenance footer. */
export const Compact: Story = {
  args: {
    variant: 'compact',
    warmth: 0.09,
    conversation: 0.03,
    caption: (
      <a
        href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        className="text-sm font-semibold text-white/90 hover:text-white hover:underline"
      >
        3rd anniversary live — the most-loved upload
      </a>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/3rd anniversary live/)).toBeInTheDocument();
    await expect(canvas.queryByTestId('devotion-footnote')).not.toBeInTheDocument();
    await expect(canvas.queryByTestId('devotion-trend')).not.toBeInTheDocument();
  },
};
