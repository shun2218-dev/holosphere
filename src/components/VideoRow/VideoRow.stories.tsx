import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { talentRef, videoRef } from '@/domain/view/refs';

import { SparklineGradient, TrendSparkline } from './TrendSparkline';
import { VideoRow } from './VideoRow';

const ACCENT = '#e879f9';
const GRADIENT_ID = 'video-row-story-spark';

const meta = {
  title: 'UI/VideoRow',
  component: VideoRow,
  decorators: [
    (Story) => (
      <div className="max-w-xl bg-[#0b0b14] p-8 text-white">
        <SparklineGradient id={GRADIENT_ID} accent={ACCENT} />
        <ol className="flex flex-col divide-y divide-white/5">
          <Story />
        </ol>
      </div>
    ),
  ],
} satisfies Meta<typeof VideoRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const talent = talentRef('pekora', { name: '兎田ぺこら', color: '#65c3e8' });

/** A full row as `NowRising` composes it: rank, talent, title, metrics, sparkline. */
export const Populated: Story = {
  args: {
    video: videoRef('vid1', 'Minecraft — building the great pyramid, day 4'),
    talent,
    testIdPrefix: 'story',
    leading: (
      <span className="flex w-9 shrink-0 items-center justify-center text-sm font-bold tabular-nums text-fuchsia-300">
        #1
      </span>
    ),
    trailing: (
      <TrendSparkline
        spark={[1000, 1400, 2600, 4100]}
        gradientId={GRADIENT_ID}
        accent={ACCENT}
        testId="story-spark"
        ariaLabel="Recent view trend"
      />
    ),
    children: <span className="font-semibold text-fuchsia-300 tabular-nums">4.1K views/day</span>,
  },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByTestId('story-link-vid1');
    await expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=vid1');
  },
};

/**
 * The bare row: no leading visual, no metrics, no trailing. Every slot is
 * optional, so a board that has only titles still gets a well-formed row rather
 * than an empty metric strip.
 */
export const SlotsEmpty: Story = {
  args: {
    video: videoRef('vid2', 'An upload with nothing measured yet'),
    talent,
    testIdPrefix: 'story',
  },
};

/**
 * Boundary: a very long title next to a sparkline. The title truncates to one
 * line so the trailing visual keeps its width instead of being pushed off.
 */
export const LongTitle: Story = {
  args: {
    video: videoRef(
      'vid3',
      '【歌枠】a stream title long enough to prove the row truncates gracefully rather than wrapping into three lines and shoving the sparkline off the edge of the card',
    ),
    talent: talentRef('unlisted-host'),
    testIdPrefix: 'story',
    trailing: (
      <TrendSparkline
        spark={[100, 180, 240]}
        gradientId={GRADIENT_ID}
        accent={ACCENT}
        testId="story-spark-long"
        ariaLabel="Recent view trend"
      />
    ),
    children: <span className="text-white/45">240 views/day</span>,
  },
};

/**
 * Boundary: a single known reading. `TrendSparkline` draws nothing below two
 * points — there is no trend yet — and the metric text carries the signal alone.
 */
export const SinglePointNoSparkline: Story = {
  args: {
    video: videoRef('vid4', 'Brand-new upload, one reading so far'),
    talent,
    testIdPrefix: 'story',
    trailing: (
      <TrendSparkline
        spark={[5000]}
        gradientId={GRADIENT_ID}
        accent={ACCENT}
        testId="story-spark-single"
        ariaLabel="Recent view trend"
      />
    ),
    children: <span className="text-white/45">1.2K views/day</span>,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('story-spark-single')).not.toBeInTheDocument();
  },
};
