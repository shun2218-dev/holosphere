import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { buildEngagementBars, type TagEngagementPayload } from '@/domain/analytics';

import { EngagementByTag } from './EngagementByTag';

// Synthetic payload: production `tag_engagement` is empty until the YouTube metrics
// sweep populates `video_stats`, so the story carries its own data to show the bars.
const payload: TagEngagementPayload = {
  metric: 'median_engagement_density',
  formula: '(likeCount + commentCount) / viewCount',
  minSampleSize: 5,
  tags: [
    { tag: 'Minecraft', medianDensity: 0.058, sampleSize: 420 },
    { tag: 'Karaoke / 歌枠', medianDensity: 0.049, sampleSize: 188 },
    { tag: 'Superchat reading / スパチャ', medianDensity: 0.041, sampleSize: 96 },
    { tag: 'Apex Legends', medianDensity: 0.027, sampleSize: 64 },
    { tag: 'Just chatting / 雑談', medianDensity: 0.022, sampleSize: 510 },
    { tag: 'Pokémon', medianDensity: 0.014, sampleSize: 22 },
  ],
};

const meta = {
  title: 'Visualizations/EngagementByTag',
  component: EngagementByTag,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b0b14', padding: 24, maxWidth: 720 }}>
        <Story />
      </div>
    ),
  ],
  args: { layout: buildEngagementBars(payload), computedAt: '2026-06-13T17:38:09.263Z' },
} satisfies Meta<typeof EngagementByTag>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('engagement-by-tag-svg')).toBeInTheDocument();
    // The densest tag (Minecraft) leads.
    await expect(canvas.getByTestId('engagement-bar-Minecraft')).toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: { layout: buildEngagementBars(null), computedAt: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('engagement-empty')).toBeInTheDocument();
  },
};
