import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { SongWall } from './SongWall';

const v = (videoId: string) => ({ videoId, vertical: true });
const l = (videoId: string) => ({ videoId, vertical: false });

const meta = {
  title: 'Music/SongWall',
  component: SongWall,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="min-h-screen p-5">
        <div className="max-w-[740px]">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof SongWall>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Vertical and landscape pictures together, each in its own shape. */
export const Populated: Story = {
  args: {
    columns: [
      [v('XZvQ8YB01UM'), v('wye1FZ0Dp0s')],
      [v('VFErP2bkF4Q'), l('8ZP5eqm4JqM'), v('missing-1')],
      [l('missing-2'), v('missing-3')],
    ],
  },
  // Only the first two rows load straight away.
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const loading = (id: string) =>
      canvas.getByTestId(`video-art-${id}`).querySelector('img')?.getAttribute('loading');
    await expect(loading('8ZP5eqm4JqM')).toBe('eager');
    await expect(loading('missing-1')).toBe('lazy');
  },
};

/** Too few for a wall. */
export const TwoVertical: Story = {
  args: { columns: [[v('XZvQ8YB01UM')], [v('wye1FZ0Dp0s')]] },
};

export const OneVertical: Story = { args: { columns: [[v('XZvQ8YB01UM')]] } };

export const OneLandscape: Story = { args: { columns: [[l('8ZP5eqm4JqM')]] } };

/** Without pictures it shows nothing, on purpose: it is decoration, and a song always has a video (#529). */
export const Empty: Story = {
  args: { columns: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('song-wall')).toBeNull();
  },
};
