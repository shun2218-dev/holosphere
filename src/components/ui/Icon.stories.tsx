import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect } from 'storybook/test';

import { ICON_NAMES, Icon } from './Icon';

const meta = {
  title: 'UI/Icon',
  component: Icon,
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The full registry, at a large size, so every glyph can be eyeballed. */
export const AllIcons: Story = {
  args: { name: 'star' },
  render: () => (
    <ul className="grid grid-cols-4 gap-6 text-white/70 sm:grid-cols-6">
      {ICON_NAMES.map((name) => (
        <li key={name} className="flex flex-col items-center gap-2 text-center">
          <Icon name={name} size="xl" />
          <span className="text-[10px] text-white/45">{name}</span>
        </li>
      ))}
    </ul>
  ),
};

/** Inline sizing: an icon defaults to `1em`, so it tracks the surrounding text. */
export const InlineWithText: Story = {
  args: { name: 'trophy' },
  render: () => (
    <p className="flex items-center gap-1.5 text-amber-200 text-sm">
      <Icon name="trophy" />
      100K+ views
    </p>
  ),
};

/**
 * The `size` scale. Sizing goes through this prop, never `className` — a `h-*`
 * passed that way is silently ignored (issue #233), which is why the prop exists.
 */
export const Sizes: Story = {
  args: { name: 'trophy' },
  render: () => (
    <div className="flex flex-wrap items-end gap-6 text-white/70">
      {(['text', 'xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => (
        <span key={size} className="flex flex-col items-center gap-2 text-center">
          <Icon name="trophy" size={size} />
          <span className="text-[10px] text-white/45">{size}</span>
        </span>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const boxes = [...canvasElement.querySelectorAll('svg[data-testid="icon-trophy"]')].map(
      (el) => el.getBoundingClientRect().height,
    );
    // text = 1em (16px here), then the fixed steps, strictly ascending.
    await expect(boxes).toEqual([16, 14, 16, 20, 24, 32]);
  },
};

/** Icons inherit `currentColor`, so per-badge tints just work. */
export const Tinted: Story = {
  args: { name: 'fire' },
  render: () => (
    <div className="flex flex-wrap items-center gap-4">
      <Icon name="fire" size="lg" className="text-orange-400" />
      <Icon name="gem" size="lg" className="text-cyan-300" />
      <Icon name="heart" size="lg" className="text-rose-300" />
      <Icon name="sparkle-new" size="lg" className="text-emerald-300" />
    </div>
  ),
};

/** A single icon at the default inline size, matching the `star` control. */
export const Single: Story = {
  args: { name: 'star', className: 'h-8 w-8 text-fuchsia-300' },
};
