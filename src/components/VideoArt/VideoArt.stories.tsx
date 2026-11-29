import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { VideoArt } from './VideoArt';

const meta = {
  title: 'Media/VideoArt',
  component: VideoArt,
  decorators: [
    (Story) => (
      <div className="bg-page p-8">
        <div className="w-64">
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof VideoArt>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The middle of a Short: its vertical picture, without the dark sides. */
export const TallShort: Story = { args: { videoId: 'XZvQ8YB01UM', shape: 'tall', size: 'lg' } };

/** A landscape video keeps its whole picture. */
export const Wide: Story = { args: { videoId: '8ZP5eqm4JqM', shape: 'wide', size: 'lg' } };

/** No picture at all: the placeholder, tinted with the talent's colour. */
export const Missing: Story = { args: { videoId: '', shape: 'tall', accentColor: '#FF8FDF' } };
