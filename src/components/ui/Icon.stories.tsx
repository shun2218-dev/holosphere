import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { ICON_NAMES, Icon } from './Icon';

const meta = {
  title: 'UI/Icon',
  component: Icon,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The full registry, at a large size, so every glyph can be eyeballed. */
export const AllIcons: Story = {
  args: { name: 'search' },
  render: () => (
    <ul className="grid grid-cols-4 gap-6 text-muted sm:grid-cols-6">
      {ICON_NAMES.map((name) => (
        <li key={name} className="flex flex-col items-center gap-2 text-center">
          <Icon name={name} size="xl" />
          <span className="text-[10px] text-muted">{name}</span>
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
    <div className="flex flex-wrap items-end gap-6 text-muted">
      {(['text', 'xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => (
        <span key={size} className="flex flex-col items-center gap-2 text-center">
          <Icon name="trophy" size={size} />
          <span className="text-[10px] text-muted">{size}</span>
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
  args: { name: 'trophy' },
  render: () => (
    <div className="flex flex-wrap items-center gap-4">
      <Icon name="trophy" size="lg" className="text-amber-200" />
      <Icon name="cake" size="lg" className="text-rose-200" />
      <Icon name="arrow-right" size="lg" className="text-accent" />
    </div>
  ),
};

/** The only sign of what it means: `title` names it for screen readers. */
export const Named: Story = {
  args: { name: 'check', size: 'xl', title: '選択中' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('img', { name: '選択中' })).toBeVisible();
  },
};
