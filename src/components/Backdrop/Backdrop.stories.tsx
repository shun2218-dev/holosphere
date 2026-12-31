import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { Backdrop } from './Backdrop';

const meta = {
  title: 'Shared/Backdrop',
  component: Backdrop,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="relative isolate min-h-[600px] p-10">
        <Story />
        <p className="text-4xl font-light">読める文字</p>
        <p className="text-muted">補助の文字</p>
        <p className="text-accent">アクセントの文字</p>
      </div>
    ),
  ],
} satisfies Meta<typeof Backdrop>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Short: Story = { args: { art: [{ videoId: 'XZvQ8YB01UM', vertical: true }] } };

export const Landscape: Story = { args: { art: [{ videoId: '8ZP5eqm4JqM', vertical: false }] } };

/** The same video at two places, the second one shown (#374). */
export const SameVideoTwice: Story = {
  args: {
    art: [
      { videoId: 'XZvQ8YB01UM', vertical: true },
      { videoId: '8ZP5eqm4JqM', vertical: false },
      { videoId: 'XZvQ8YB01UM', vertical: true },
    ],
    active: 2,
  },
};

/** Nothing to show: the page stays plain navy. */
export const Empty: Story = { args: { art: [] } };

/** Behind a page in a talent's own colours. */
export const Faint: Story = {
  args: { art: [{ videoId: 'XZvQ8YB01UM', vertical: true }], tone: 'faint' },
};
