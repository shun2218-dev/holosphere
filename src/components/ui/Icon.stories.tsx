import type { Meta, StoryObj } from '@storybook/nextjs-vite';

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
          <Icon name={name} className="h-7 w-7" />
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

/** Icons inherit `currentColor`, so per-badge tints just work. */
export const Tinted: Story = {
  args: { name: 'fire' },
  render: () => (
    <div className="flex flex-wrap items-center gap-4">
      <Icon name="fire" className="h-6 w-6 text-orange-400" />
      <Icon name="gem" className="h-6 w-6 text-cyan-300" />
      <Icon name="heart" className="h-6 w-6 text-rose-300" />
      <Icon name="sparkle-new" className="h-6 w-6 text-emerald-300" />
    </div>
  ),
};

/** A single icon at the default inline size, matching the `star` control. */
export const Single: Story = {
  args: { name: 'star', className: 'h-8 w-8 text-fuchsia-300' },
};
